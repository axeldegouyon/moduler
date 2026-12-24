/**
 * Write a price.
 *
 * @param amount The amount.
 * @param currency Its currency.
 * @param locale The reader's locale.
 * @returns For example `12,50 €`.
 */
export function formatPrice(amount: number, currency: string, locale: string): string {
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(amount);
}

/**
 * Write a date.
 *
 * @param value An ISO date or date and time.
 * @param locale The reader's locale.
 * @param withYear Whether the year matters.
 * @returns For example `5 January`.
 */
export function formatDate(value: string, locale: string, withYear = false): string {
  return new Date(value).toLocaleDateString(locale, {
    day: "numeric",
    month: "long",
    ...(withYear && { year: "numeric" }),
    // A plain day must not move with the reader's time zone.
    ...(value.length === 10 && { timeZone: "UTC" }),
  });
}

/**
 * Write a date and a time.
 *
 * @param value An ISO date and time.
 * @param locale The reader's locale.
 * @returns For example `5 January 2026 at 14:30`.
 */
export function formatDateTime(value: string, locale: string): string {
  return new Date(value).toLocaleString(locale, { dateStyle: "long", timeStyle: "short" });
}

/** @param code A country code. @param locale The reader's locale. @returns The country's name. */
export function countryName(code: string, locale: string): string {
  return new Intl.DisplayNames([locale], { type: "region" }).of(code.toUpperCase()) ?? code;
}
