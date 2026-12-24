export type PayoutProvider = "PAYPAL" | "STRIPE";

export interface PayoutRequest {
  payoutId: string;
  /** Sent again unchanged on a retry, so that the provider pays once. */
  idempotencyKey: string;
  amount: number;
  currencyCode: string;
  account: string;
}

/** Where a payout is. A paid one can still be returned later. */
export type PayoutState =
  { state: "PENDING" } | { state: "PAID" } | { state: "FAILED"; reason: string };

export type PayoutWebhook = { externalEventId: string } & (
  | { kind: "payout"; providerRef: string; result: PayoutState }
  | { kind: "account"; account: string; ready: boolean }
  | { kind: "ignored" }
);

/** Raised when a provider refuses a payout for good; a retry would be refused again. */
export class PayoutRefusedError extends Error {
  /** @param reason The provider's code. */
  constructor(readonly reason: string) {
    super(`The payout was refused: ${reason}`);
    this.name = "PayoutRefusedError";
  }
}

/** Pays affiliates through one provider. */
export interface AffiliatePayoutGateway {
  readonly provider: PayoutProvider;
  /**
   * Prepare the account that receives payouts.
   *
   * @param affiliate The affiliate; `account` is the email or account id already known.
   * @param returnUrl Where the provider sends the affiliate back.
   * @returns The account, whether it can be paid, and the page to finish on, if any.
   */
  onboard(
    affiliate: { id: string; email: string; account: string | null },
    returnUrl: string,
  ): Promise<{ account: string; ready: boolean; url: string | null }>;
  /**
   * Send a payout.
   *
   * @param payout The payout.
   * @returns The provider's reference and its state.
   * @throws {PayoutRefusedError} If the provider refuses it for good; other errors can be retried.
   */
  send(payout: PayoutRequest): Promise<{ providerRef: string; result: PayoutState }>;
  /** @param providerRef A sent payout. @returns Its state. */
  getStatus(providerRef: string): Promise<PayoutState>;
  /**
   * Check and read a webhook.
   *
   * @param rawBody The exact body.
   * @param headers The headers.
   * @returns What it says, or null when it is not from the provider.
   */
  verifyWebhook(
    rawBody: string,
    headers: Readonly<Record<string, unknown>>,
  ): Promise<PayoutWebhook | null>;
}
