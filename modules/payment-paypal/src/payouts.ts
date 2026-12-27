import {
  type AffiliatePayoutGateway,
  PayoutRefusedError,
  type PayoutRequest,
  type PayoutState,
  type PayoutWebhook,
} from "@modulerjs/config";
import { type PayPalClient, PayPalError, toMoney } from "./client.ts";

interface PayoutBatch {
  batch_header: { payout_batch_id: string; batch_status?: string };
  items?: PayoutItem[];
}

interface PayoutItem {
  payout_item_id: string;
  payout_batch_id: string;
  transaction_status: string;
  errors?: { name?: string };
}

/** The statuses of a batch that will never be paid. */
const REFUSED_BATCHES = ["DENIED", "CANCELED"];

/** Pays affiliates by PayPal email, with one batch per payout. */
export class PayPalPayoutsGateway implements AffiliatePayoutGateway {
  readonly provider = "PAYPAL";

  private readonly client: Pick<PayPalClient, "request" | "verifyWebhook">;
  private readonly webhookId: string;

  /** @param client PayPal's client. @param webhookId The webhook of the payouts. */
  constructor(client: Pick<PayPalClient, "request" | "verifyWebhook">, webhookId: string) {
    this.client = client;
    this.webhookId = webhookId;
  }

  /** @inheritdoc PayPal needs no onboarding: an email is enough. */
  async onboard(affiliate: { email: string; account: string | null }) {
    return { account: affiliate.account ?? affiliate.email, ready: true, url: null };
  }

  /** @inheritdoc */
  async send(payout: PayoutRequest): Promise<{ providerRef: string; result: PayoutState }> {
    try {
      const { batch_header } = await this.client.request<PayoutBatch>(
        "POST",
        "/v1/payments/payouts",
        {
          sender_batch_header: { sender_batch_id: payout.idempotencyKey },
          items: [
            {
              recipient_type: "EMAIL",
              receiver: payout.account,
              amount: {
                currency: toMoney(payout.amount, payout.currencyCode).currency_code,
                value: toMoney(payout.amount, payout.currencyCode).value,
              },
              sender_item_id: payout.payoutId,
            },
          ],
        },
        payout.idempotencyKey,
      );
      return { providerRef: batch_header.payout_batch_id, result: { state: "PENDING" } };
    } catch (error) {
      if (!(error instanceof PayPalError)) throw error;
      // A batch sent twice is refused with a link to the first one, which is still paid.
      const sent = error.links
        .map((link) => /\/v1\/payments\/payouts\/([^/?#]+)$/.exec(link)?.[1])
        .find(Boolean);
      if (sent) return { providerRef: decodeURIComponent(sent), result: { state: "PENDING" } };
      if (!error.retryable) throw new PayoutRefusedError(error.issue);
      throw error;
    }
  }

  /** @inheritdoc */
  async getStatus(providerRef: string): Promise<PayoutState> {
    const { batch_header, items = [] } = await this.client.request<Partial<PayoutBatch>>(
      "GET",
      `/v1/payments/payouts/${encodeURIComponent(providerRef)}`,
    );
    const status = batch_header?.batch_status ?? "";
    if (REFUSED_BATCHES.includes(status)) return { state: "FAILED", reason: status };
    return items[0] ? this.stateOf(items[0]) : { state: "PENDING" };
  }

  /** @inheritdoc */
  async verifyWebhook(
    rawBody: string,
    headers: Readonly<Record<string, unknown>>,
  ): Promise<PayoutWebhook | null> {
    if (!(await this.client.verifyWebhook(this.webhookId, rawBody, headers))) return null;
    const event = JSON.parse(rawBody) as {
      id: string;
      event_type: string;
      resource: PayoutItem | PayoutBatch;
    };
    const { resource } = event;
    if (event.event_type === "PAYMENT.PAYOUTSBATCH.DENIED" && "batch_header" in resource) {
      return {
        externalEventId: event.id,
        kind: "payout",
        providerRef: resource.batch_header.payout_batch_id,
        result: { state: "FAILED", reason: "DENIED" },
      };
    }
    if (!event.event_type.startsWith("PAYMENT.PAYOUTS-ITEM.") || "batch_header" in resource) {
      return { externalEventId: event.id, kind: "ignored" };
    }
    return {
      externalEventId: event.id,
      kind: "payout",
      providerRef: resource.payout_batch_id,
      result: await this.stateOf(resource),
    };
  }

  /**
   * Translate PayPal's status. An unclaimed payout is cancelled first, because its recipient
   * could still accept it after the commissions were paid again.
   *
   * @param item The payout at PayPal.
   * @returns Its state.
   */
  private async stateOf(item: PayoutItem): Promise<PayoutState> {
    switch (item.transaction_status) {
      case "SUCCESS":
        return { state: "PAID" };
      case "UNCLAIMED": {
        const cancelled = await this.client.request<PayoutItem>(
          "POST",
          `/v1/payments/payouts-item/${encodeURIComponent(item.payout_item_id)}/cancel`,
        );
        return cancelled.transaction_status === "RETURNED"
          ? { state: "FAILED", reason: "UNCLAIMED" }
          : { state: "PENDING" };
      }
      case "FAILED":
      case "RETURNED":
      case "BLOCKED":
      case "REFUNDED":
      case "REVERSED":
      case "CANCELED":
        return { state: "FAILED", reason: item.errors?.name ?? item.transaction_status };
      default:
        return { state: "PENDING" };
    }
  }
}
