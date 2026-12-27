import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import {
  type ShippingMethodSpec,
  type ShippingRateSpec,
  StatusMap,
  type SupplierCallback,
  type SupplierCapabilities,
  type SupplierCatalogItem,
  SupplierError,
  type SupplierGateway,
  type SupplierOrderRequest,
  type SupplierOrderSnapshot,
} from "@modulerjs/config";

export const SANDBOX_SIGNATURE_HEADER = "x-sandbox-signature";

const STATUS_MAP = new StatusMap({
  accepted: { stage: "RECEIVED" },
  packing: { stage: "PREPARING" },
  in_transit: { stage: "SHIPPED" },
  delivered: { stage: "DELIVERED" },
  cancelled: { stage: "CANCELLED" },
  address_check: { hold: true },
});

export interface SandboxStep {
  status: string;
  /** Milliseconds after the order was placed. */
  afterMs: number;
}

export interface SandboxOptions {
  /** Key that signs the callbacks. */
  callbackSecret: string;
  /** What it sells. Without it, the supplier accepts every SKU, and says neither stock nor cost. */
  catalog?: SupplierCatalogItem[];
  countries?: string[];
  currencyCode?: string;
  schedule?: SandboxStep[];
  capabilities?: Partial<SupplierCapabilities>;
  now?: () => Date;
}

interface SandboxOrder {
  ref: string;
  lines: SupplierOrderRequest["lines"];
  placedAt: Date;
  forcedStatus?: string;
}

const MINUTE = 60_000;
const DEFAULT_SCHEDULE: SandboxStep[] = [
  { status: "accepted", afterMs: 0 },
  { status: "packing", afterMs: 2 * MINUTE },
  { status: "in_transit", afterMs: 5 * MINUTE },
  { status: "delivered", afterMs: 10 * MINUTE },
];

const METHODS: ShippingMethodSpec[] = [
  { code: "STANDARD", name: "Standard" },
  { code: "EXPRESS", name: "Express" },
];

/** Weight bands in grams, with the cost of each method. */
const BANDS = [
  { from: 0, to: 500, STANDARD: 3.9, EXPRESS: 7.9 },
  { from: 500, to: 2000, STANDARD: 5.9, EXPRESS: 10.9 },
  { from: 2000, to: 10_000, STANDARD: 8.9, EXPRESS: 16.9 },
] as const;

/**
 * A simulated supplier that keeps its orders in memory. It moves each order through a
 * schedule, signs callbacks and fails on demand. It keeps no recipient data.
 */
export class SandboxSupplierAdapter implements SupplierGateway {
  readonly #orders = new Map<string, SandboxOrder>();
  readonly #refsByKey = new Map<string, string>();
  readonly #options: SandboxOptions;
  #failures = 0;

  /**
   * @param options The simulated catalog, coverage and schedule.
   */
  constructor(options: SandboxOptions) {
    if (!options.callbackSecret) throw new Error("The sandbox needs a callback secret");
    this.#options = options;
  }

  /** @returns The number of orders held. */
  get orderCount(): number {
    return this.#orders.size;
  }

  /**
   * Make the next calls fail as if the supplier were down.
   *
   * @param calls How many calls fail.
   */
  failNext(calls: number): void {
    this.#failures = calls;
  }

  /**
   * Force the raw status of an order, whatever its schedule says.
   *
   * @param ref The order.
   * @param status The raw status.
   * @throws {SupplierError} If the order does not exist.
   */
  setStatus(ref: string, status: string): void {
    this.#order(ref).forcedStatus = status;
  }

  /**
   * Build the callback the supplier sends when an order changes.
   *
   * @param ref The order.
   * @param eventId The event's id; a repeated callback keeps the same one.
   * @returns The body and its signed headers.
   */
  signCallback(
    ref: string,
    eventId: string = randomUUID(),
  ): { rawBody: string; headers: Record<string, string> } {
    const rawBody = JSON.stringify({ event_id: eventId, order_ref: ref });
    return { rawBody, headers: { [SANDBOX_SIGNATURE_HEADER]: this.#sign(rawBody) } };
  }

  /** @inheritdoc */
  capabilities(): SupplierCapabilities {
    return {
      cancel: true,
      returns: true,
      tracking: true,
      catalog: this.#options.catalog !== undefined,
      callbacks: true,
      ...this.#options.capabilities,
    };
  }

  /** @inheritdoc */
  async placeOrder(request: SupplierOrderRequest): Promise<{ ref: string }> {
    this.#maybeFail();
    const known = this.#refsByKey.get(request.idempotencyKey);
    if (known) return { ref: known };
    const { catalog } = this.#options;
    for (const { supplierSku } of catalog ? request.lines : []) {
      if (!catalog!.some((item) => item.supplierSku === supplierSku)) {
        throw new SupplierError(`Unknown supplier SKU ${supplierSku}`, false);
      }
    }
    const ref = `SBX-${randomUUID().slice(0, 8).toUpperCase()}`;
    this.#orders.set(ref, { ref, lines: request.lines, placedAt: this.#now() });
    this.#refsByKey.set(request.idempotencyKey, ref);
    return { ref };
  }

  /** @inheritdoc */
  async cancelOrder(ref: string): Promise<void> {
    this.#maybeFail();
    const { stage } = STATUS_MAP.translate(this.#status(this.#order(ref)).status);
    if (stage === "SHIPPED" || stage === "DELIVERED") {
      throw new SupplierError("The order is already shipped", false);
    }
    this.setStatus(ref, "cancelled");
  }

  /** @inheritdoc */
  async getOrderSnapshot(ref: string): Promise<SupplierOrderSnapshot> {
    this.#maybeFail();
    const { status, occurredAt } = this.#status(this.#order(ref));
    const translated = STATUS_MAP.translate(status);
    const shipped = translated.stage === "SHIPPED" || translated.stage === "DELIVERED";
    return {
      ...translated,
      occurredAt,
      trackings: shipped
        ? [
            {
              carrier: "sandbox-post",
              trackingNumber: `T-${ref}`,
              trackingUrl: `https://tracking.example.com/T-${ref}`,
            },
          ]
        : [],
    };
  }

  /** @inheritdoc */
  async createReturn(ref: string): Promise<{ returnRef: string; instructions: string }> {
    this.#maybeFail();
    return {
      returnRef: `RET-${this.#order(ref).ref}`,
      instructions: "Put the items in their parcel and hand it to the sandbox carrier.",
    };
  }

  /** @inheritdoc */
  async fetchCatalog(): Promise<SupplierCatalogItem[]> {
    this.#maybeFail();
    return structuredClone(this.#options.catalog ?? []);
  }

  /** @inheritdoc */
  async listShippingMethods(): Promise<ShippingMethodSpec[]> {
    this.#maybeFail();
    return structuredClone(METHODS);
  }

  /** @inheritdoc */
  async fetchShippingRates(): Promise<ShippingRateSpec[]> {
    this.#maybeFail();
    const { countries = ["fr", "be"], currencyCode = "eur" } = this.#options;
    return countries.flatMap((countryCode) =>
      BANDS.flatMap((band) =>
        (["STANDARD", "EXPRESS"] as const).map((methodCode) => ({
          methodCode,
          countryCode,
          weightFromG: band.from,
          weightToG: band.to,
          cost: { amount: band[methodCode], currencyCode },
          handlingDays: { min: 1, max: 2 },
          transitDays: methodCode === "EXPRESS" ? { min: 1, max: 1 } : { min: 2, max: 4 },
        })),
      ),
    );
  }

  /** @inheritdoc */
  verifyCallback(
    rawBody: string,
    headers: Readonly<Record<string, string | undefined>>,
  ): SupplierCallback | null {
    if (!this.capabilities().callbacks) return null;
    const received = Buffer.from(headers[SANDBOX_SIGNATURE_HEADER] ?? "");
    const expected = Buffer.from(this.#sign(rawBody));
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) return null;
    const body = JSON.parse(rawBody) as { event_id: string; order_ref: string };
    return { externalEventId: body.event_id, supplierRef: body.order_ref };
  }

  /**
   * Find an order.
   *
   * @param ref The order.
   * @returns The order.
   * @throws {SupplierError} If it does not exist.
   */
  #order(ref: string): SandboxOrder {
    const order = this.#orders.get(ref);
    if (!order) throw new SupplierError("Unknown supplier order", false);
    return order;
  }

  /**
   * Work out the raw status of an order from its schedule.
   *
   * @param order The order.
   * @returns The status and when it was reached.
   */
  #status(order: SandboxOrder): { status: string; occurredAt: Date } {
    if (order.forcedStatus) return { status: order.forcedStatus, occurredAt: this.#now() };
    const elapsed = this.#now().getTime() - order.placedAt.getTime();
    const reached = (this.#options.schedule ?? DEFAULT_SCHEDULE).filter(
      (step) => step.afterMs <= elapsed,
    );
    const step = reached.at(-1) ?? { status: "accepted", afterMs: 0 };
    return {
      status: step.status,
      occurredAt: new Date(order.placedAt.getTime() + step.afterMs),
    };
  }

  /**
   * Fail when a failure was requested.
   *
   * @throws {SupplierError} While requested failures remain.
   */
  #maybeFail(): void {
    if (this.#failures <= 0) return;
    this.#failures -= 1;
    throw new SupplierError("The sandbox supplier is unavailable");
  }

  /**
   * Sign a callback body.
   *
   * @param rawBody The body.
   * @returns The signature, in hexadecimal.
   */
  #sign(rawBody: string): string {
    return createHmac("sha256", this.#options.callbackSecret).update(rawBody).digest("hex");
  }

  /** @returns The current time, from the configured clock. */
  #now(): Date {
    return this.#options.now?.() ?? new Date();
  }
}
