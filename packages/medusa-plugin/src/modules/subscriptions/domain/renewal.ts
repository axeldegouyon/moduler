const DAY_MS = 86_400_000;

/**
 * Add calendar days to an ISO date.
 *
 * @param day The date, without a time.
 * @param days How many days to add.
 * @returns The resulting ISO date.
 */
export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Plan the next attempt of a failed charge, spread evenly over the store's retry period.
 *
 * @param attempts Attempts made so far, at least one.
 * @param retry The store's retry schedule.
 * @param now The current time.
 * @returns The next attempt, or null after the last one.
 */
export function nextChargeAttempt(
  attempts: number,
  retry: { attempts: number; overDays: number },
  now: Date,
): Date | null {
  if (attempts >= retry.attempts) return null;
  return new Date(now.getTime() + (retry.overDays * DAY_MS) / (retry.attempts - 1));
}
