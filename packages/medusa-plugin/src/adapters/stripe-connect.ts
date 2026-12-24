import { createHmac } from "node:crypto";
import { safeEqual } from "../lib/crypto";
import {
  type AffiliatePayoutGateway,
  PayoutRefusedError,
  type PayoutRequest,
  type PayoutState,
  type PayoutWebhook,
} from "../services/payouts/ports";

const API = "https://api.stripe.com";
const TIMEOUT_MS = 20_000;
const TOLERANCE_S = 300;
/** Currencies Stripe counts without decimals. */
const WHOLE_CURRENCIES = new Set([
  "bif",
  "clp",
  "djf",
  "gnf",
  "jpy",
  "kmf",
  "krw",
  "mga",
  "pyg",
  "rwf",
  "ugx",
  "vnd",
  "vuv",
  "xaf",
  "xof",
  "xpf",
]);

type Form = { [key: string]: string | number | boolean | Form };

/** Pays affiliates on their own Stripe account. Stripe checks their identity, not the store. */
export class StripeConnectGateway implements AffiliatePayoutGateway {
  readonly provider = "STRIPE";

  /** @param options The store's Stripe keys. @param http The HTTP client. */
  constructor(
    private readonly options: { apiKey: string; webhookSecret: string },
    private readonly http: typeof fetch = (input, init) => fetch(input, init),
  ) {}

  /** @inheritdoc */
  async onboard(
    affiliate: { id: string; email: string; account: string | null },
    returnUrl: string,
  ) {
    const account = affiliate.account
      ? await this.call<{ id: string; payouts_enabled: boolean }>(
          "GET",
          `/v1/accounts/${encodeURIComponent(affiliate.account)}`,
        )
      : await this.call<{ id: string; payouts_enabled: boolean }>(
          "POST",
          "/v1/accounts",
          {
            type: "express",
            email: affiliate.email,
            capabilities: { transfers: { requested: true } },
            metadata: { affiliate_id: affiliate.id },
          },
          `connect-account-${affiliate.id}`,
        );
    if (account.payouts_enabled) return { account: account.id, ready: true, url: null };
    const link = await this.call<{ url: string }>("POST", "/v1/account_links", {
      account: account.id,
      refresh_url: returnUrl,
      return_url: returnUrl,
      type: "account_onboarding",
    });
    return { account: account.id, ready: false, url: link.url };
  }

  /** @inheritdoc A transfer to a connected account is done as soon as Stripe accepts it. */
  async send(payout: PayoutRequest): Promise<{ providerRef: string; result: PayoutState }> {
    const currency = payout.currencyCode.toLowerCase();
    const { id } = await this.call<{ id: string }>(
      "POST",
      "/v1/transfers",
      {
        amount: Math.round(payout.amount * (WHOLE_CURRENCIES.has(currency) ? 1 : 100)),
        currency,
        destination: payout.account,
        metadata: { payout_id: payout.payoutId },
      },
      payout.idempotencyKey,
    );
    return { providerRef: id, result: { state: "PAID" } };
  }

  /** @inheritdoc */
  async getStatus(providerRef: string): Promise<PayoutState> {
    const transfer = await this.call<{ reversed: boolean }>(
      "GET",
      `/v1/transfers/${encodeURIComponent(providerRef)}`,
    );
    return transfer.reversed ? { state: "FAILED", reason: "REVERSED" } : { state: "PAID" };
  }

  /** @inheritdoc */
  async verifyWebhook(
    rawBody: string,
    headers: Readonly<Record<string, unknown>>,
  ): Promise<PayoutWebhook | null> {
    if (!this.isSigned(rawBody, headers["stripe-signature"])) return null;
    const event = JSON.parse(rawBody) as {
      id: string;
      type: string;
      data: { object: { id: string; payouts_enabled?: boolean } };
    };
    const { object } = event.data;
    if (event.type === "account.updated") {
      return {
        externalEventId: event.id,
        kind: "account",
        account: object.id,
        ready: object.payouts_enabled === true,
      };
    }
    if (event.type === "transfer.reversed") {
      return {
        externalEventId: event.id,
        kind: "payout",
        providerRef: object.id,
        result: { state: "FAILED", reason: "REVERSED" },
      };
    }
    return { externalEventId: event.id, kind: "ignored" };
  }

  /** @param rawBody The body. @param header Stripe's signature header. @returns True when both match. */
  private isSigned(rawBody: string, header: unknown): boolean {
    if (typeof header !== "string") return false;
    const parts = header.split(",").map((part) => part.split("=", 2) as [string, string]);
    const timestamp = Number(parts.find(([key]) => key === "t")?.[1]);
    if (!timestamp || Math.abs(Date.now() / 1000 - timestamp) > TOLERANCE_S) return false;
    const expected = createHmac("sha256", this.options.webhookSecret)
      .update(`${timestamp}.${rawBody}`)
      .digest("hex");
    return parts.some(([key, value]) => key === "v1" && safeEqual(value ?? "", expected));
  }

  /**
   * Call Stripe.
   *
   * @param method The HTTP method.
   * @param path The path.
   * @param body The parameters.
   * @param idempotencyKey Makes a repeated request return the first result.
   * @returns The response.
   * @throws {PayoutRefusedError} If Stripe refuses for good; other errors can be retried.
   */
  private async call<T>(
    method: "GET" | "POST",
    path: string,
    body?: Form,
    idempotencyKey?: string,
  ): Promise<T> {
    const response = await this.http(`${API}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${this.options.apiKey}`,
        ...(body && { "content-type": "application/x-www-form-urlencoded" }),
        ...(idempotencyKey && { "idempotency-key": idempotencyKey }),
      },
      ...(body && { body: encodeForm(body).toString() }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.ok) return (await response.json()) as T;
    const { error } = (await response.json().catch(() => ({}))) as {
      error?: { code?: string; type?: string };
    };
    const reason = error?.code ?? error?.type ?? String(response.status);
    // An empty balance is refilled by the next sales, so that payout is worth another try.
    const retryable =
      response.status === 409 ||
      response.status === 429 ||
      response.status >= 500 ||
      reason === "balance_insufficient";
    if (retryable) throw new Error(`Stripe answered ${response.status}: ${reason}`);
    throw new PayoutRefusedError(reason);
  }
}

/** @param form Nested parameters. @param prefix The parent's key. @returns Stripe's form encoding. */
function encodeForm(form: Form, prefix = ""): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(form)) {
    const name = prefix ? `${prefix}[${key}]` : key;
    if (typeof value === "object") {
      encodeForm(value, name).forEach((nested, nestedName) => params.append(nestedName, nested));
    } else params.append(name, String(value));
  }
  return params;
}
