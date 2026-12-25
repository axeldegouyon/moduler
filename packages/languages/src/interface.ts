import { de } from "./languages/de/interface.js";
import { en } from "./languages/en/interface.js";
import { es } from "./languages/es/interface.js";
import { fr } from "./languages/fr/interface.js";
import { languageOf, type Text } from "./text.js";

/** The name of a text of the storefront. */
export type MessageKey = keyof typeof en;

/** Every text of the storefront, in one language. */
export type Messages = Readonly<Record<MessageKey, Text>>;

/** The languages of the storefront. */
export const INTERFACES: Readonly<Record<string, Messages>> = { en, fr, es, de };

/**
 * Build the texts of a locale: Moduler's neutral ones, then the store's.
 *
 * @param locale The locale, for example `fr-BE`.
 * @param overrides The store's texts; a language Moduler does not have needs them all.
 * @returns Every text; English where a language has none.
 */
export function createMessages(locale: string, overrides: Partial<Messages> = {}): Messages {
  return { ...(INTERFACES[languageOf(locale)] ?? en), ...overrides };
}
