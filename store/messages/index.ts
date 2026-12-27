import type { Messages } from "@modulerjs/languages/interface";
import { de } from "./de.ts";
import { en, type ThemeMessages } from "./en.ts";
import { es } from "./es.ts";
import { fr } from "./fr.ts";

export type { ThemeMessages } from "./en.ts";

/** The texts of the views, and any text of the kit the store words its own way. */
export type StoreMessages = ThemeMessages & Partial<Messages>;

/** One entry per language of the store. */
const MESSAGES: Readonly<Record<string, StoreMessages>> = { en, fr, es, de };

/**
 * Get the store's texts in a locale.
 *
 * @param locale The locale; `fr-BE` uses `fr` unless it has its own entry.
 * @returns The texts.
 */
export function storeMessages(locale: string): StoreMessages {
  return MESSAGES[locale] ?? MESSAGES[locale.split("-")[0]!] ?? en;
}
