/** Member states of the European Union, as ISO 3166-1 alpha-2 codes. */
const EU_COUNTRIES = new Set(
  "at be bg hr cy cz dk ee fi fr de gr hu ie it lv lt lu mt nl pl pt ro sk si es se".split(" "),
);

export interface SafetyInfo {
  manufacturer_name?: string | null;
  manufacturer_address?: string | null;
  manufacturer_country?: string | null;
  responsible_person_name?: string | null;
  responsible_person_address?: string | null;
  product_identifier?: string | null;
  /** Warning text per locale. */
  warnings?: Record<string, unknown> | null;
}

/**
 * List what a product lacks before it can be sold in the EU.
 *
 * @param info The safety information, if any.
 * @param locales The store's locales, each of which needs its warnings.
 * @returns The names of the missing fields; empty when the information is complete.
 */
export function missingSafetyFields(
  info: SafetyInfo | null | undefined,
  locales: readonly string[],
): string[] {
  const value = info ?? {};
  const required: (keyof SafetyInfo)[] = [
    "manufacturer_name",
    "manufacturer_address",
    "manufacturer_country",
    "product_identifier",
  ];
  const country = value.manufacturer_country?.toLowerCase();
  if (country && !EU_COUNTRIES.has(country)) {
    required.push("responsible_person_name", "responsible_person_address");
  }
  const isBlank = (field: unknown) => typeof field !== "string" || field.trim() === "";
  return [
    ...required.filter((field) => isBlank(value[field])),
    ...locales
      .filter((locale) => isBlank(value.warnings?.[locale]))
      .map((locale) => `warnings.${locale}`),
  ];
}
