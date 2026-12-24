import { en, type MessageKey, type Messages } from "./en.js";
import { fr } from "./fr.js";

export type { MessageKey, Messages } from "./en.js";

const DEFAULTS: Readonly<Record<string, Messages>> = { en, fr };

/**
 * Build the texts of a locale: the kit's neutral ones, then the store's.
 *
 * @param locale The locale, for example `fr-BE`.
 * @param overrides The store's texts; a language the kit does not know needs them all.
 * @returns Every text.
 */
export function createMessages(locale: string, overrides: Partial<Messages> = {}): Messages {
  return { ...(DEFAULTS[locale.slice(0, 2)] ?? en), ...overrides };
}

export type Translate = (key: MessageKey, values?: Record<string, string | number>) => string;

/**
 * Get the function that writes texts.
 *
 * @param messages The texts of a locale.
 * @returns A function that fills the `{placeholders}` of a text.
 */
export function translator(messages: Messages): Translate {
  return (key, values = {}) =>
    messages[key].replace(/\{(\w+)\}/g, (placeholder, name: string) =>
      String(values[name] ?? placeholder),
    );
}
