import { de } from "./languages/de/documents.js";
import { en } from "./languages/en/documents.js";
import { es } from "./languages/es/documents.js";
import { fr } from "./languages/fr/documents.js";
import { languageOf } from "./text.js";

/** The words of a PDF document, by key. */
export type DocumentTexts = Readonly<Record<keyof typeof en, string>>;

/** The languages of the documents. */
export const DOCUMENTS: Readonly<Record<string, DocumentTexts>> = { en, fr, es, de };

/**
 * Get the words of the documents in a language.
 *
 * @param locale The language; English is used for one that has no texts.
 * @returns The words.
 */
export function documentTextsFor(locale: string): DocumentTexts {
  return DOCUMENTS[languageOf(locale)] ?? en;
}
