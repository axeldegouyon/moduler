import { de } from "./languages/de/admin.js";
import { en } from "./languages/en/admin.js";
import { es } from "./languages/es/admin.js";
import { fr } from "./languages/fr/admin.js";
import { languageOf, type Text } from "./text.js";

/** The name of a text of the admin. */
export type AdminTextKey = keyof typeof en;

/** Every text that Moduler adds to the admin, in one language. */
export type AdminTexts = Readonly<Record<AdminTextKey, Text>>;

/** What an alert to the operators is about. */
export type AlertName =
  Extract<AdminTextKey, `alert.${string}.title`> extends `alert.${infer Name}.title` ? Name : never;

/** The languages of the admin. */
export const ADMIN_TEXTS: Readonly<Record<string, AdminTexts>> = { en, fr, es, de };

/** @param locale The operator's language. @returns The texts; English when there are none. */
export function adminTextsFor(locale: string): AdminTexts {
  return ADMIN_TEXTS[languageOf(locale)] ?? en;
}
