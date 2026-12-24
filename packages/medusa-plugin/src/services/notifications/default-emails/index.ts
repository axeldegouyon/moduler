import { en } from "./en";
import { fr } from "./fr";
import type { EmailCopies } from "./models";

export * from "./models";

const COPIES: Readonly<Record<string, EmailCopies>> = { en, fr };

/** The words of a store's emails, by language; they replace the default ones. */
export type CustomEmailCopies = Readonly<Record<string, Partial<EmailCopies>>>;

/**
 * Get the words of the emails in a language. English is used for a language that has none.
 *
 * @param locale The language.
 * @param custom The store's own words.
 * @returns The words.
 */
export function copiesFor(locale: string, custom: CustomEmailCopies = {}): EmailCopies {
  const language = locale.split("-")[0];
  return { ...(COPIES[language] ?? en), ...(custom[locale] ?? custom[language]) } as EmailCopies;
}

/** A `{name}` placeholder, with its `?` and its filter. */
export const PLACEHOLDER = /\{(\w+)\??(?:\|(\w+))?\}/g;

/** @param line A line of an email. @returns The property without which it is left out, if any. */
export function optionalOf(line: string): string | undefined {
  return /\{(\w+)\?/.exec(line)?.[1];
}

/** @param value A text. @returns It, safe inside HTML. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
