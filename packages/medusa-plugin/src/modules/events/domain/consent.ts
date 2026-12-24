/** Months after which a consent choice is asked again. */
export const CONSENT_VALID_MONTHS = 6;

/**
 * Tell whether a consent choice still allows its purpose.
 *
 * @param latest The most recent choice for the purpose, if any.
 * @param now The current time.
 * @returns True only for a granted choice that has not expired.
 */
export function isConsentValid(
  latest: { granted: boolean; recorded_at: Date } | undefined,
  now: Date,
): boolean {
  if (!latest?.granted) return false;
  const expiresAt = new Date(latest.recorded_at);
  expiresAt.setUTCMonth(expiresAt.getUTCMonth() + CONSENT_VALID_MONTHS);
  return expiresAt > now;
}
