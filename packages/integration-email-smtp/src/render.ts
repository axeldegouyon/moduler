import { EMAIL_MODELS, type EmailBlock, type TransactionalMessage } from "@modulerjs/config";
import {
  copiesFor,
  type CustomEmailCopies,
  type EmailCopy,
  escapeHtml,
  optionalOf,
  PLACEHOLDER,
} from "@modulerjs/languages/emails";
import { directionOf } from "@modulerjs/languages";

export interface RenderedMessage {
  subject: string;
  html: string;
  text: string;
  /** Who answers go to, when it is not the store. */
  replyTo?: string;
}

/** A paragraph: plain text, and the address it links to when it is a link. */
interface Paragraph {
  text: string;
  href?: string;
  look?: "button" | "small";
}

interface Parcel {
  carrier?: string | null;
  number?: string | null;
  url?: string | null;
}

type Data = Readonly<Record<string, unknown>>;

const DATE_STYLES: Readonly<Record<string, Intl.DateTimeFormatOptions>> = {
  date: { dateStyle: "long", timeZone: "UTC" },
  datetime: { dateStyle: "long", timeStyle: "short", timeZone: "UTC" },
};

/**
 * Put the values of an email in a line.
 *
 * @param line The line, with its placeholders.
 * @param data The values.
 * @param locale The language of the dates.
 * @returns The line; a missing value leaves nothing.
 */
function fill(line: string, data: Data, locale: string): string {
  return line.replace(PLACEHOLDER, (_match, name: string, filter?: string) => {
    const value = data[name];
    if (value === null || value === undefined) return "";
    const style = filter && DATE_STYLES[filter];
    if (!style) return String(value);
    return new Intl.DateTimeFormat(locale, style).format(new Date(value as string | Date));
  });
}

/** @param value What should be a list. @returns The list, or an empty one. */
const listOf = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);

/** What each block of an email shows. */
const BLOCKS: Readonly<Record<EmailBlock, (data: Data) => Paragraph[]>> = {
  items: ({ items }) => itemsOf(items),
  withdrawn_items: ({ withdrawn_items }) => itemsOf(withdrawn_items),
  trackings: ({ trackings }) =>
    listOf<Parcel>(trackings).map(({ carrier, number, url }) => ({
      text: [carrier, number].filter(Boolean).join(": "),
      href: url ?? undefined,
    })),
};

/** @param items The items of an order. @returns One paragraph that lists them. */
function itemsOf(items: unknown): Paragraph[] {
  const lines = listOf<{ title: string; quantity: number }>(items).map(
    ({ title, quantity }) => `${quantity} × ${title}`,
  );
  return lines.length > 0 ? [{ text: lines.join("\n") }] : [];
}

/** @param paragraph A paragraph. @returns Its HTML; the values are escaped here and only here. */
function toHtml({ text, href, look }: Paragraph): string {
  const content = escapeHtml(text).replace(/\r?\n/g, "<br>");
  const color = look === "button" ? "#ffffff" : "#1a1a1a";
  const button = "display:inline-block;padding:12px 20px;background:#1a1a1a;text-decoration:none;";
  // Only web addresses become links, whatever a supplier writes in a tracking link.
  const link =
    href && /^https?:\/\//i.test(href)
      ? `<a href="${escapeHtml(href)}" style="${look === "button" ? button : ""}color:${color}">${content}</a>`
      : content;
  const small = look === "small" ? "font-size:12px;color:#595959;" : "";
  return `<p style="margin:0 0 16px;${small}">${link}</p>`;
}

/**
 * Write a transactional email from Moduler's default words, or the store's own.
 *
 * @param message The email.
 * @param store The store's name.
 * @param custom The store's own words.
 * @returns The subject and both versions of the body.
 */
export function renderMessage(
  { template, locale, data }: TransactionalMessage,
  store: { name: string },
  custom?: CustomEmailCopies,
): RenderedMessage {
  const copies = copiesFor(locale, custom);
  const copy = copies[template] as EmailCopy;
  const { link, blocks = [], replyTo } = EMAIL_MODELS[template];
  const optional = (value: unknown) => (typeof value === "string" && value ? value : undefined);

  const paragraphs: Paragraph[] = copy.text
    .filter((line) => {
      const name = optionalOf(line);
      return !name || Boolean(data[name]);
    })
    .map((line) => ({ text: fill(line, data, locale) }));
  for (const block of blocks) paragraphs.push(...BLOCKS[block](data));
  const action = link && optional(data[link]);
  if (action && copy.action) paragraphs.push({ text: copy.action, href: action, look: "button" });
  // The right to withdraw must be one click away from every email about an order.
  const withdrawal = optional(data.withdrawal_url);
  if (withdrawal) {
    paragraphs.push({ text: copies.labels.withdraw, href: withdrawal, look: "small" });
  }
  paragraphs.push({ text: store.name, look: "small" });

  const subject = fill(copy.subject, data, locale).replace(/\s+/g, " ").trim();
  return {
    subject,
    text: paragraphs.map(({ text, href }) => (href ? `${text}: ${href}` : text)).join("\n\n"),
    html: `<!doctype html>
<html lang="${escapeHtml(locale)}" dir="${directionOf(locale)}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:24px;background:#ffffff">
<div style="max-width:600px;margin:0 auto;font:16px/1.5 Helvetica,Arial,sans-serif;color:#1a1a1a">
${paragraphs.map(toHtml).join("\n")}
</div>
</body>
</html>`,
    replyTo: replyTo ? optional(data[replyTo]) : undefined,
  };
}
