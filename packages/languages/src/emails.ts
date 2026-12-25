import type { DefaultEmailName } from "@modulerjs/config";
import { de } from "./languages/de/emails.js";
import { en } from "./languages/en/emails.js";
import { es } from "./languages/es/emails.js";
import { fr } from "./languages/fr/emails.js";
import { languageOf } from "./text.js";

/**
 * The words of an email. `{name}` shows a property of the event that sends it, `{name|date}`
 * writes it as a date, and a line with `{name?}` is left out when the event has no such value.
 */
export interface EmailCopy {
  subject: string;
  text: readonly string[];
  /** Label of the button, for an email with a link. */
  action?: string;
}

/** The emails of one language; a campaign with several steps has one text per step. */
export type EmailCopies = Readonly<Record<DefaultEmailName, EmailCopy | readonly EmailCopy[]>> & {
  readonly labels: { readonly withdraw: string; readonly unsubscribe: string };
};

/** The languages of the emails. */
export const EMAILS: Readonly<Record<string, EmailCopies>> = { en, fr, es, de };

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
  const language = languageOf(locale);
  return { ...(EMAILS[language] ?? en), ...(custom[locale] ?? custom[language]) } as EmailCopies;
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
