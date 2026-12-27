import type { DisputeProvider, DisputeStatus, DisputeWebhook } from "@modulerjs/config";
import { isSignedByStripe, stripeUnits } from "./webhooks.ts";

/** What each of Stripe's statuses means for the store. */
const STATUSES: Readonly<Record<string, DisputeStatus>> = {
  warning_needs_response: "OPEN",
  needs_response: "OPEN",
  // A dispute that was lost, and that the bank can still be asked to look at again.
  appeal_needs_response: "OPEN",
  warning_under_review: "UNDER_REVIEW",
  under_review: "UNDER_REVIEW",
  appeal_under_review: "UNDER_REVIEW",
  // An inquiry that never became a chargeback, or one that Stripe prevented: nothing is taken.
  warning_closed: "WON",
  prevented: "WON",
  won: "WON",
  lost: "LOST",
};

interface StripeDispute {
  id: string;
  amount: number;
  currency: string;
  payment_intent: string | { id: string } | null;
  reason: string;
  status: string;
  created: number;
  evidence_details?: { due_by?: number | null } | null;
}

/** Reads the disputes of card payments, from the webhook that Medusa already uses. */
export class StripeDisputes implements DisputeProvider {
  readonly provider = "STRIPE";
  /** Where a payment keeps the id that a dispute names. */
  readonly paymentKey = "id";

  private readonly options: { webhookSecret: string; apiKey: string };

  /** @param options The store's Stripe secrets. */
  constructor(options: { webhookSecret: string; apiKey: string }) {
    this.options = options;
  }

  /** @inheritdoc */
  isAbout(body: Readonly<Record<string, unknown>>): boolean {
    return typeof body.type === "string" && body.type.startsWith("charge.dispute.");
  }

  /** @inheritdoc */
  async read(
    rawBody: string,
    headers: Readonly<Record<string, unknown>>,
  ): Promise<DisputeWebhook | null> {
    if (!isSignedByStripe(rawBody, headers["stripe-signature"], this.options.webhookSecret)) {
      return null;
    }
    const event = JSON.parse(rawBody) as {
      id: string;
      created: number;
      data: { object: StripeDispute };
    };
    const { object } = event.data;
    const currency = object.currency.toLowerCase();
    const due = object.evidence_details?.due_by;
    const intent = object.payment_intent;
    return {
      eventId: event.id,
      paymentRef: (typeof intent === "string" ? intent : intent?.id) ?? null,
      report: {
        provider: "STRIPE",
        ref: object.id,
        amount: object.amount / stripeUnits(currency),
        currencyCode: currency,
        reason: object.reason,
        status: STATUSES[object.status] ?? "UNDER_REVIEW",
        dueBy: due ? new Date(due * 1000) : null,
        openedAt: new Date(object.created * 1000),
        reportedAt: new Date(event.created * 1000),
      },
    };
  }

  /** @inheritdoc */
  portalUrl(ref: string): string {
    const isTest = /^(sk|rk)_test_/.test(this.options.apiKey);
    return `https://dashboard.stripe.com/${isTest ? "test/" : ""}disputes/${encodeURIComponent(ref)}`;
  }
}
