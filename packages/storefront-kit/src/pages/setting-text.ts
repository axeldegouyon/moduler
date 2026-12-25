import { type StoreConfig, storeVariables } from "@modulerjs/config";

/** The parts of the store config that a page may show: what the store promises, and who it is. */
const SECTIONS = new Set([
  "identity",
  "returns",
  "links",
  "affiliates",
  "lifecycle",
  "subscriptions",
  "consent",
  "retention",
  "security",
]);

/** The settings that are one text or one number, by their path. */
const SETTINGS: ReadonlyMap<string, readonly string[]> = new Map(
  storeVariables()
    .filter(({ path, format }) => SECTIONS.has(path[0]!) && ["text", "number"].includes(format))
    .map(({ path }) => [path.join("."), path]),
);

/** @param name The path of a setting. @returns Whether a page may show it. */
export function isPageSetting(name: string): boolean {
  return SETTINGS.has(name);
}

/**
 * Get a setting as a page shows it.
 *
 * @param config The store config.
 * @param name The path of the setting, for example `returns.windowDays`.
 * @param locale The language of the page.
 * @returns Its value, or a dash when the store has none.
 */
export function settingText(config: StoreConfig, name: string, locale: string): string {
  const value = SETTINGS.get(name)?.reduce<unknown>(
    (part, key) => (part as Record<string, unknown> | undefined)?.[key],
    config,
  );
  if (typeof value === "number") return new Intl.NumberFormat(locale).format(value);
  return typeof value === "string" ? value : "–";
}
