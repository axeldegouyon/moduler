/**
 * Tell whether a consent choice still allows its purpose.
 *
 * @param latest The most recent choice for the purpose, if any.
 * @param validDays Days after which the choice is asked again.
 * @param now The current time.
 * @returns True only for a granted choice that has not expired.
 */
export function isConsentValid(
  latest: { granted: boolean; recorded_at: Date } | undefined,
  validDays: number,
  now: Date,
): boolean {
  if (!latest?.granted) return false;
  return latest.recorded_at.getTime() + validDays * 86_400_000 > now.getTime();
}
