import { type DefaultEmailName, EMAIL_MODELS } from "@modulerjs/config";
import {
  copiesFor,
  type EmailCopies,
  type EmailCopy,
  escapeHtml,
  optionalOf,
  PLACEHOLDER,
} from "@modulerjs/languages/emails";

/** The user property of Dittofeed that holds the event an email is about. */
export const EVENT_PROPERTY = "event";

export interface RenderedEmail {
  from: string;
  name: string;
  replyTo: string;
  subject: string;
  /** MJML and Liquid, as Dittofeed's editor shows them. */
  body: string;
}

export interface Sender {
  storeName: string;
  storeUrl: string;
  fromAddress: string;
  supportEmail: string;
  locales: readonly string[];
  defaultLocale: string;
}

const FILTERS: Readonly<Record<string, string>> = {
  date: 'date: "%d/%m/%Y"',
  datetime: 'date: "%d/%m/%Y %H:%M"',
};

/**
 * Turn the `{name}` placeholders of a text into Liquid.
 *
 * @param text The text.
 * @param isHtml Whether values must be escaped: some of them are typed by visitors.
 * @returns The Liquid.
 */
function fill(text: string, isHtml: boolean): string {
  return text.replace(PLACEHOLDER, (_match, name: string, filter?: string) => {
    const filters = [filter && FILTERS[filter], isHtml && "escape | newline_to_br"];
    return `{{ ${[`e.${name}`, ...filters.filter(Boolean)].join(" | ")} }}`;
  });
}

/**
 * Write one branch per language, then one per step.
 *
 * @param name The email.
 * @param sender The store.
 * @param write Writes the content of a branch.
 * @returns The Liquid.
 */
function branches(
  name: DefaultEmailName,
  sender: Sender,
  write: (copy: EmailCopy, labels: EmailCopies["labels"]) => string,
): string {
  const localized = (locale: string) => {
    const copies = copiesFor(locale);
    const copy = copies[name];
    if (!Array.isArray(copy)) return write(copy as EmailCopy, copies.labels);
    const steps = (copy as EmailCopy[]).map(
      (step, index) => `{% when ${index + 1} %}${write(step, copies.labels)}`,
    );
    return `{% case e.step %}${steps.join("")}{% endcase %}`;
  };
  const others = sender.locales.filter((locale) => locale !== sender.defaultLocale);
  const main = localized(sender.defaultLocale);
  if (others.length === 0) return main;
  const cases = others.map((locale) => `{% when "${locale}" %}${localized(locale)}`);
  return `{% case locale %}${cases.join("")}{% else %}${main}{% endcase %}`;
}

/** @param line A line of an email. @returns Its MJML, shown only when its optional value exists. */
function paragraph(line: string): string {
  const optional = optionalOf(line);
  const content = text(fill(line, true));
  return optional ? `{% if e.${optional} %}${content}{% endif %}` : content;
}

const text = (content: string, attributes = "") =>
  `\n        <mj-text${attributes}>${content}</mj-text>`;

const BLOCKS = {
  items: text(
    "{% for item in e.items %}{{ item.quantity }} × {{ item.title | escape }}<br/>{% endfor %}",
  ),
  withdrawn_items: text(
    "{% for item in e.withdrawn_items %}{{ item.quantity }} × {{ item.title | escape }}<br/>{% endfor %}",
  ),
  trackings: text(
    '{% for parcel in e.trackings %}{{ parcel.carrier | escape }}: {% if parcel.url %}<a href="{{ parcel.url | escape }}">{{ parcel.number | escape }}</a>{% else %}{{ parcel.number | escape }}{% endif %}<br/>{% endfor %}',
  ),
} as const;

/**
 * Write a default email.
 *
 * @param name The email.
 * @param sender The store.
 * @returns What Dittofeed needs.
 */
export function renderEmail(name: DefaultEmailName, sender: Sender): RenderedEmail {
  const { link, blocks = [], replyTo, isCampaign } = EMAIL_MODELS[name];
  // Dittofeed refuses to send an email that reads a missing value outside an `if`.
  const setup = `{% assign e = user.${EVENT_PROPERTY} %}{% if user.locale %}{% assign locale = user.locale %}{% else %}{% assign locale = "${sender.defaultLocale}" %}{% endif %}`;
  const home = `${sender.storeUrl}/{{ locale }}`;
  const body = branches(name, sender, (copy, labels) => {
    const button =
      copy.action &&
      `\n        <mj-button href="${link ? `{{ e.${link} | escape }}` : home}">${copy.action}</mj-button>`;
    const small = ' font-size="12px" color="#595959"';
    return [
      ...copy.text.map(paragraph),
      ...blocks.map((block) => BLOCKS[block]),
      button ?? "",
      // The right to withdraw must be one click away from every email about an order.
      `{% if e.withdrawal_url %}${text(`<a href="{{ e.withdrawal_url | escape }}">${labels.withdraw}</a>`, small)}{% endif %}`,
      isCampaign ? text(`{% unsubscribe_link ${labels.unsubscribe} %}`, small) : "",
    ].join("");
  });
  return {
    from: sender.fromAddress,
    name: sender.storeName,
    replyTo: replyTo ? `{{ user.${EVENT_PROPERTY}.${replyTo} }}` : sender.supportEmail,
    subject: `${setup}${branches(name, sender, (copy) => fill(copy.subject, false))}`,
    body: `${setup}<mjml>
  <mj-head>
    <mj-attributes>
      <mj-all font-family="Helvetica, Arial, sans-serif" />
      <mj-text font-size="16px" line-height="1.5" color="#1a1a1a" />
      <mj-button background-color="#1a1a1a" color="#ffffff" font-size="16px" align="left" />
    </mj-attributes>
  </mj-head>
  <mj-body>
    <mj-section>
      <mj-column>${body}
        <mj-text font-size="12px" color="#595959">${escapeHtml(sender.storeName)}</mj-text>
      </mj-column>
    </mj-section>
  </mj-body>
</mjml>`,
  };
}
