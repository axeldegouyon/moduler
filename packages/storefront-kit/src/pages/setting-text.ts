import { PAGE_SETTINGS, type StorefrontConfig } from "@modulerjs/config";

/** @param name The path of a setting. @returns Whether a page may show it. */
export function isPageSetting(name: string): boolean {
  return PAGE_SETTINGS.has(name);
}

/**
 * Get a setting as a page shows it.
 *
 * @param config The store config.
 * @param name The path of the setting, for example `returns.windowDays`.
 * @param locale The language of the page.
 * @returns Its value, or a dash when the store has none.
 */
export function settingText(config: StorefrontConfig, name: string, locale: string): string {
  if (!isPageSetting(name)) return "–";
  const value = name
    .split(".")
    .reduce<unknown>((part, key) => (part as Record<string, unknown> | undefined)?.[key], config);
  if (typeof value === "number") return new Intl.NumberFormat(locale).format(value);
  return typeof value === "string" ? value : "–";
}
