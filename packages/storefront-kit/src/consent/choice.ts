/** A visitor's choice, kept in a cookie so that the server can read it too. */
export interface ConsentChoice {
  /** Random pseudonymous id, created with the first choice. */
  subjectId: string;
  analytics: boolean;
  marketing: boolean;
  policyVersion: string;
  /** When the choice was made, in milliseconds. */
  at: number;
}

export const CONSENT_COOKIE = "moduler_consent";

/**
 * Read a stored choice.
 *
 * @param value The cookie's value, already decoded.
 * @param validDays How long a choice counts; by default as long as its cookie lasts.
 * @param now The current time.
 * @returns The choice, or null when there is none, or it is unreadable or too old.
 */
export function parseChoice(
  value: string | undefined,
  validDays = Infinity,
  now = Date.now(),
): ConsentChoice | null {
  if (!value) return null;
  try {
    const choice = JSON.parse(value) as ConsentChoice;
    const isValid =
      typeof choice.subjectId === "string" &&
      typeof choice.at === "number" &&
      now - choice.at < validDays * 86_400_000;
    return isValid
      ? { ...choice, analytics: choice.analytics === true, marketing: choice.marketing === true }
      : null;
  } catch {
    return null;
  }
}
