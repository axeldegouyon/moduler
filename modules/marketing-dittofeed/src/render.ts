import { CAMPAIGN_MODELS, type CampaignName } from "@modulerjs/config";
import { escapeHtml } from "@modulerjs/config/email";
import {
  copiesFor,
  type EmailCopies,
  type EmailCopy,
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

/**
 * Turn the `{name}` placeholders of a text into Liquid.
 *
 * @param text The text.
 * @param isHtml Whether values must be escaped.
 * @returns The Liquid.
 */
function fill(text: string, isHtml: boolean): string {
  return text.replace(PLACEHOLDER, (_match, name: string) =>
    isHtml ? `{{ e.${name} | escape }}` : `{{ e.${name} }}`,
  );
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
  name: CampaignName,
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

const text = (content: string, attributes = "") =>
  `\n        <mj-text${attributes}>${content}</mj-text>`;

/**
 * Write a campaign email.
 *
 * @param name The email.
 * @param sender The store.
 * @returns What Dittofeed needs.
 */
export function renderEmail(name: CampaignName, sender: Sender): RenderedEmail {
  const { link } = CAMPAIGN_MODELS[name];
  // Dittofeed refuses to send an email that reads a missing value outside an `if`.
  const setup = `{% assign e = user.${EVENT_PROPERTY} %}{% if user.locale %}{% assign locale = user.locale %}{% else %}{% assign locale = "${sender.defaultLocale}" %}{% endif %}`;
  const href = link ? `{{ e.${link} | escape }}` : `${sender.storeUrl}/{{ locale }}`;
  const small = ' font-size="12px" color="#595959"';
  const body = branches(name, sender, (copy, labels) =>
    [
      ...copy.text.map((line) => text(fill(line, true))),
      copy.action ? `\n        <mj-button href="${href}">${copy.action}</mj-button>` : "",
      text(`{% unsubscribe_link ${labels.unsubscribe} %}`, small),
    ].join(""),
  );
  return {
    from: sender.fromAddress,
    name: sender.storeName,
    replyTo: sender.supportEmail,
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
        <mj-text${small}>${escapeHtml(sender.storeName)}</mj-text>
      </mj-column>
    </mj-section>
  </mj-body>
</mjml>`,
  };
}
