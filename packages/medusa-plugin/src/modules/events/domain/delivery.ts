export const DELIVERY_STATUSES = [
  "PENDING",
  "SENT",
  "SKIPPED_NO_CONSENT",
  "SKIPPED_NO_EMAIL",
  "FAILED",
] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

const MINUTE = 60_000;
const RETRY_WINDOW = 24 * 60 * MINUTE;

/**
 * Plan the next attempt of a failed delivery: the wait doubles from one minute, and
 * attempts stop once 24 hours have been used.
 *
 * @param attempts Attempts made so far, at least one.
 * @param now The current time.
 * @returns The time of the next attempt, or null when the delivery has failed for good.
 */
export function nextAttemptAt(attempts: number, now: Date): Date | null {
  const waited = MINUTE * (2 ** (attempts - 1) - 1);
  const wait = MINUTE * 2 ** (attempts - 1);
  return waited + wait > RETRY_WINDOW ? null : new Date(now.getTime() + wait);
}
