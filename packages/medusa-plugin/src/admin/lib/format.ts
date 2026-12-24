/** @param amount An amount. @param currency Its currency. @returns The amount as the operator reads it. */
export function money(amount: number | string | null, currency: string): string {
  if (amount === null) return "–";
  return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(Number(amount));
}

/** @param value An ISO date, or nothing. @returns The day and time as the operator reads them. */
export function dateTime(value: string | null | undefined): string {
  if (!value) return "–";
  return new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/** @param code A code such as `IN_MANUAL_QUEUE`. @returns `In manual queue`. */
export function words(code: string): string {
  const text = code.replaceAll("_", " ").toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** @param date A date. @returns Its UTC day, `YYYY-MM-DD`. */
export function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}
