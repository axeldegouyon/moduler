import type { z } from "zod";
import type { FulfilmentStage } from "./events.js";
import type { BaseConfig } from "./store-config.js";

export interface Money {
  amount: number;
  currencyCode: string;
}

/** Inclusive number of working days. */
export interface DayRange {
  min: number;
  max: number;
}

/** The only customer data that leaves for a supplier. */
export interface SupplierRecipient {
  firstName: string;
  lastName: string;
  company?: string;
  address1: string;
  address2?: string;
  postalCode: string;
  city: string;
  province?: string;
  countryCode: string;
  phone?: string;
}

export interface SupplierOrderRequest {
  /** Repeating a request with the same key must return the first order. */
  idempotencyKey: string;
  /** Order number printed on the parcel; not a Moduler identifier. */
  reference: string;
  shippingMethodCode: string;
  recipient: SupplierRecipient;
  lines: { supplierSku: string; quantity: number }[];
}

export interface Tracking {
  carrier: string;
  trackingNumber: string;
  trackingUrl?: string;
}

/** State of a supplier order, already translated to Moduler's stages. */
export interface SupplierOrderSnapshot {
  /** Raw supplier status, shown to operators only. */
  supplierStatus: string;
  /** Absent when the supplier status says nothing about progress. */
  stage?: FulfilmentStage;
  onHold: boolean;
  holdReason?: string;
  trackings: Tracking[];
  plannedDeliveryAt?: Date;
  occurredAt?: Date;
}

export interface SupplierCatalogItem {
  supplierSku: string;
  unitCost: Money;
  /** Absent when the supplier does not report stock. */
  stock?: number;
}

export interface ShippingMethodSpec {
  code: string;
  name: string;
}

/** Price of a method for one country and the weights in [weightFromG, weightToG). */
export interface ShippingRateSpec {
  methodCode: string;
  countryCode: string;
  weightFromG: number;
  weightToG: number;
  cost: Money;
  handlingDays: DayRange;
  transitDays: DayRange;
}

export interface SupplierCapabilities {
  cancel: boolean;
  returns: boolean;
  tracking: boolean;
  catalog: boolean;
  callbacks: boolean;
}

/** What a supplier callback says once its signature is verified. */
export interface SupplierCallback {
  /** Unique per supplier, so that a repeated call is processed once. */
  externalEventId: string;
  supplierRef: string;
}

/**
 * Port to the store's supplier. One adapter package implements it per supplier; the
 * contract suite of `@modulerjs/supplier-testkit` checks every implementation.
 *
 * A method whose capability is off is never called by the workflows.
 */
export interface SupplierGateway {
  capabilities(): SupplierCapabilities;
  placeOrder(request: SupplierOrderRequest): Promise<{ ref: string }>;
  cancelOrder(ref: string): Promise<void>;
  getOrderSnapshot(ref: string): Promise<SupplierOrderSnapshot>;
  createReturn(
    ref: string,
    items: { supplierSku: string; quantity: number }[],
  ): Promise<{ returnRef: string; instructions?: string }>;
  fetchCatalog(): Promise<SupplierCatalogItem[]>;
  listShippingMethods(): Promise<ShippingMethodSpec[]>;
  fetchShippingRates(): Promise<ShippingRateSpec[]>;
  /**
   * Authenticate and read a callback.
   *
   * @returns The callback, or null when its signature or content is not valid.
   */
  verifyCallback(
    rawBody: string,
    headers: Readonly<Record<string, string | undefined>>,
  ): SupplierCallback | null;
}

/**
 * How to reach one kind of supplier. A store installs its connectors in its code; an operator
 * chooses among them in the admin, once per supplier.
 */
export interface SupplierConnector<Settings extends z.ZodObject = z.ZodObject> {
  /** The environment variables that hold its keys. The admin shows which ones are missing. */
  secrets?: readonly string[];
  /** What it needs to know about the account, such as its number. Never a secret. */
  settings?: Settings;
  /**
   * Build the adapter. It runs once per supplier, and again when its settings change.
   *
   * @param context The store, the environment that holds the keys, and the supplier's settings.
   */
  create(context: {
    config: BaseConfig;
    env: Readonly<Record<string, string | undefined>>;
    settings: z.output<Settings>;
  }): SupplierGateway;
}

/**
 * Describe a connector, so that the type of its settings is known.
 *
 * @param connector The connector.
 * @returns The same connector.
 */
export function defineSupplierConnector<Settings extends z.ZodObject>(
  connector: SupplierConnector<Settings>,
): SupplierConnector {
  // The registry checks the settings with the same schema before it calls `create`.
  return connector as unknown as SupplierConnector;
}

/** Failure of a supplier call. */
export class SupplierError extends Error {
  /**
   * @param message What failed, without customer data.
   * @param retryable False when the same request can never succeed.
   */
  constructor(
    message: string,
    readonly retryable = true,
  ) {
    super(message);
    this.name = "SupplierError";
  }
}

export type StatusMapping = { stage: FulfilmentStage } | { hold: true };

/** Translates one supplier's status codes; an unknown code becomes a HOLD. */
export class StatusMap {
  readonly #mappings: ReadonlyMap<string, StatusMapping>;

  /**
   * @param mappings Moduler stage or HOLD for each supplier status.
   */
  constructor(mappings: Readonly<Record<string, StatusMapping>>) {
    this.#mappings = new Map(Object.entries(mappings));
  }

  /**
   * Translate a supplier status.
   *
   * @param supplierStatus The raw status.
   * @returns The stage, or a hold with its reason.
   */
  translate(
    supplierStatus: string,
  ): Pick<SupplierOrderSnapshot, "supplierStatus" | "stage" | "onHold" | "holdReason"> {
    const mapping = this.#mappings.get(supplierStatus);
    if (!mapping) {
      return {
        supplierStatus,
        onHold: true,
        holdReason: `Unknown supplier status: ${supplierStatus}`,
      };
    }
    if ("hold" in mapping) {
      return { supplierStatus, onHold: true, holdReason: `Supplier status: ${supplierStatus}` };
    }
    return { supplierStatus, stage: mapping.stage, onHold: false };
  }
}
