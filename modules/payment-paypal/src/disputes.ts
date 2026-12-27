import type { DisputeProvider, DisputeStatus, DisputeWebhook } from "@modulerjs/config";
import type { PayPalClient } from "./client.ts";

/** What each result means for the store. */
const OUTCOMES: Readonly<Record<string, DisputeStatus>> = {
  RESOLVED_BUYER_FAVOUR: "LOST",
  // The store accepted the customer's claim.
  ACCEPTED: "LOST",
  RESOLVED_SELLER_FAVOUR: "WON",
  RESOLVED_WITH_PAYOUT: "WON",
  CANCELED_BY_BUYER: "WON",
  DENIED: "WON",
  // Another dispute on the same payment goes on.
  NONE: "WON",
};

interface PayPalDispute {
  dispute_id: string;
  create_time: string;
  update_time?: string;
  reason?: string;
  status: string;
  dispute_amount: { currency_code: string; value: string };
  disputed_transactions?: { seller_transaction_id?: string }[];
  dispute_outcome?: { outcome_code?: string };
  seller_response_due_date?: string;
}

/** Reads the disputes of PayPal payments, from the webhook that Medusa already uses. */
export class PayPalDisputes implements DisputeProvider {
  readonly provider = "PAYPAL";
  /** Where a payment keeps the id that a dispute names. */
  readonly paymentKey = "capture_id";

  private readonly client: Pick<PayPalClient, "verifyWebhook">;
  private readonly options: { webhookId: string; environment: "sandbox" | "live" };

  /** @param client PayPal's API. @param options The webhook and the environment of the store. */
  constructor(
    client: Pick<PayPalClient, "verifyWebhook">,
    options: { webhookId: string; environment: "sandbox" | "live" },
  ) {
    this.client = client;
    this.options = options;
  }

  /** @inheritdoc */
  isAbout(body: Readonly<Record<string, unknown>>): boolean {
    return typeof body.event_type === "string" && body.event_type.startsWith("CUSTOMER.DISPUTE.");
  }

  /** @inheritdoc */
  async read(
    rawBody: string,
    headers: Readonly<Record<string, unknown>>,
  ): Promise<DisputeWebhook | null> {
    if (!(await this.client.verifyWebhook(this.options.webhookId, rawBody, headers))) return null;
    const event = JSON.parse(rawBody) as {
      id: string;
      create_time: string;
      resource: PayPalDispute;
    };
    const { resource } = event;
    return {
      eventId: event.id,
      paymentRef: resource.disputed_transactions?.[0]?.seller_transaction_id ?? null,
      report: {
        provider: "PAYPAL",
        ref: resource.dispute_id,
        amount: Number(resource.dispute_amount.value),
        currencyCode: resource.dispute_amount.currency_code.toLowerCase(),
        reason: (resource.reason ?? "OTHER").toLowerCase(),
        status: statusOf(resource),
        dueBy: resource.seller_response_due_date
          ? new Date(resource.seller_response_due_date)
          : null,
        openedAt: new Date(resource.create_time),
        reportedAt: new Date(resource.update_time ?? event.create_time),
      },
    };
  }

  /** @inheritdoc */
  portalUrl(ref: string): string {
    const host =
      this.options.environment === "sandbox" ? "www.sandbox.paypal.com" : "www.paypal.com";
    return `https://${host}/resolutioncenter/${encodeURIComponent(ref)}`;
  }
}

/** @param dispute PayPal's dispute. @returns Its status for the store. */
function statusOf({ status, dispute_outcome }: PayPalDispute): DisputeStatus {
  // A result this version does not know waits for an operator instead of a guess about money.
  if (status === "RESOLVED") return OUTCOMES[dispute_outcome?.outcome_code ?? ""] ?? "UNDER_REVIEW";
  return status === "OPEN" || status === "WAITING_FOR_SELLER_RESPONSE" ? "OPEN" : "UNDER_REVIEW";
}
