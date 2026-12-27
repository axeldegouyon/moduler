import {
  type AffiliatePayoutGateway,
  PayoutRefusedError,
  type PayoutRequest,
  type PayoutState,
  type PayoutWebhook,
} from "@modulerjs/config";
import { isSignedByStripe, stripeUnits } from "./webhooks.ts";

const API = "https://api.stripe.com";
const TIMEOUT_MS = 20_000;
type Form = { [key: string]: string | number | boolean | Form };

interface ConnectAccount {
  id: string;
  payouts_enabled?: boolean;
  capabilities?: { transfers?: string };
}

/**
 * Tell whether an account can be paid: the store may transfer to it, and it may pay out.
 *
 * @param account The account at Stripe.
 * @returns True when both are allowed.
 */
function isReady({ payouts_enabled, capabilities }: ConnectAccount): boolean {
  return payouts_enabled === true && capabilities?.transfers === "active";
}

/** Pays affiliates on their own Stripe account. Stripe checks their identity, not the store. */
export class StripeConnectGateway implements AffiliatePayoutGateway {
  readonly provider = "STRIPE";

  private readonly options: { apiKey: string; webhookSecret: string };
  private readonly http: typeof fetch;

  /** @param options The store's Stripe keys. @param http The HTTP client. */
  constructor(
    options: { apiKey: string; webhookSecret: string },
    http: typeof fetch = (input, init) => fetch(input, init),
  ) {
    this.options = options;
    this.http = http;
  }

  /** @inheritdoc */
  async onboard(
    affiliate: { id: string; email: string; account: string | null },
    returnUrl: string,
  ) {
    const account = affiliate.account
      ? await this.call<ConnectAccount>(
          "GET",
          `/v1/accounts/${encodeURIComponent(affiliate.account)}`,
        )
      : await this.call<ConnectAccount>(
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
    if (isReady(account)) return { account: account.id, ready: true, url: null };
    const link = await this.call<{ url: string }>("POST", "/v1/account_links", {
      account: account.id,
      refresh_url: returnUrl,
      return_url: returnUrl,
      type: "account_onboarding",
    });
    return { account: account.id, ready: false, url: link.url };
  }

  /** @inheritdoc */
  async send(payout: PayoutRequest): Promise<{ providerRef: string; result: PayoutState }> {
    // A transfer to a connected account is done as soon as Stripe accepts it.
    const currency = payout.currencyCode.toLowerCase();
    const { id } = await this.call<{ id: string }>(
      "POST",
      "/v1/transfers",
      {
        amount: Math.round(payout.amount * stripeUnits(currency)),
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
    if (!isSignedByStripe(rawBody, headers["stripe-signature"], this.options.webhookSecret)) {
      return null;
    }
    const event = JSON.parse(rawBody) as {
      id: string;
      type: string;
      data: { object: ConnectAccount & { reversed?: boolean } };
    };
    const { object } = event.data;
    if (event.type === "account.updated") {
      return {
        externalEventId: event.id,
        kind: "account",
        account: object.id,
        ready: isReady(object),
      };
    }
    // Stripe also sends this for a part of a transfer. The affiliate keeps the rest, so the
    // commissions of the payout are not owed again.
    if (event.type === "transfer.reversed" && object.reversed) {
      return {
        externalEventId: event.id,
        kind: "payout",
        providerRef: object.id,
        result: { state: "FAILED", reason: "REVERSED" },
      };
    }
    return { externalEventId: event.id, kind: "ignored" };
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
