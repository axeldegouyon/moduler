import type { DisputeRecord, DisputeReport } from "../../modules/disputes/service";

/** A message of a provider about a dispute, once its signature is checked. */
export interface DisputeWebhook {
  /** The same for a repeated message. */
  eventId: string;
  /** The provider's id of the payment. */
  paymentRef: string | null;
  report: DisputeReport;
}

/** Port to a payment provider, for the payments its customers contest. */
export interface DisputeProvider {
  readonly provider: DisputeRecord["provider"];
  /** The key of a payment's data that holds the id a dispute names. */
  readonly paymentKey: string;
  /** @param body A webhook, not checked yet. @returns Whether it is about a dispute. */
  isAbout(body: Readonly<Record<string, unknown>>): boolean;
  /**
   * @param rawBody The exact body received.
   * @param headers The headers received.
   * @returns The message, or null when the provider did not sign it.
   */
  read(rawBody: string, headers: Readonly<Record<string, unknown>>): Promise<DisputeWebhook | null>;
  /** @param ref The provider's id of a dispute. @returns The page where the store answers it. */
  portalUrl(ref: string): string;
}
