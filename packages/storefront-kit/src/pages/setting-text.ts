import { SETTINGS, type StorefrontConfig } from "@modulerjs/config";

/** The settings that a page may show: what the store promises, and who it is. */
const SECTIONS = new Set([
  "identity",
  "returns",
  "links",
  "affiliates",
  "lifecycle",
  "subscriptions",
  "consent",
  "retention",
]);

/** What a page also shows, although it is not a setting: how long a session lasts. */
const SESSIONS = ["security.customerSessionDays", "security.affiliateSessionDays"];

/** Those that are one text or one number, by their path. */
const SHOWN: ReadonlySet<string> = new Set([
  ...SETTINGS.filter(
    ({ key, type }) => SECTIONS.has(key.split(".")[0]!) && ["text", "number"].includes(type),
  ).map(({ key }) => key),
  ...SESSIONS,
]);

/** @param name The path of a setting. @returns Whether a page may show it. */
export function isPageSetting(name: string): boolean {
  return SHOWN.has(name);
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
