import type { EmailTemplate } from "@moduler/config";

/** The marketing emails a store may start from; the operator reviews and starts each one. */
export const CAMPAIGN_NAMES = [
  "cart_abandoned",
  "browse_abandoned",
  "how_to_use",
  "review_request",
  "cross_sell",
  "customer_inactive",
] as const;
export type CampaignName = (typeof CAMPAIGN_NAMES)[number];

export type DefaultEmailName = EmailTemplate | CampaignName;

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

export interface EmailModel {
  /** The event that sends the email. */
  event: string;
  /** Property that holds the address of the button; the store itself by default. */
  link?: string;
  /** The parts shown under the text. */
  blocks?: readonly ("items" | "trackings" | "withdrawn_items")[];
  /** Property that holds the address to answer to; the store by default. */
  replyTo?: string;
  isCampaign?: boolean;
}

const order = { link: "status_url", blocks: ["items"] } as const;
const subscription = { link: "manage_url", blocks: ["items"] } as const;

const TRANSACTIONAL: Readonly<Record<EmailTemplate, Omit<EmailModel, "event">>> = {
  order_placed: order,
  order_preparing: order,
  order_shipped: { link: "status_url", blocks: ["trackings", "items"] },
  order_delivered: order,
  order_cancelled: order,
  order_refunded: order,
  withdrawal_acknowledged: { link: "status_url", blocks: ["withdrawn_items"] },
  privacy_confirm: { link: "confirm_url" },
  customer_sign_in: { link: "sign_in_url" },
  affiliate_sign_in: { link: "sign_in_url" },
  affiliate_payout_method_missing: { link: "portal_url" },
  affiliate_payout_method_changed: {},
  subscription_renewal_notice: subscription,
  subscription_payment_failed: subscription,
  subscription_paused: subscription,
  subscription_postponed: subscription,
  subscription_cancelled: subscription,
  contact_message: { replyTo: "reply_to" },
  operator_alert: {},
  operator_password_reset: { link: "reset_url" },
};

const CAMPAIGNS: Readonly<Record<CampaignName, EmailModel>> = {
  cart_abandoned: { event: "cart.abandoned", link: "resume_url" },
  browse_abandoned: { event: "product.browse_abandoned" },
  how_to_use: { event: "order.delivered" },
  review_request: { event: "review.requested", link: "review_url" },
  cross_sell: { event: "order.cross_sell_due" },
  customer_inactive: { event: "customer.inactive" },
};

/** Every default email, by name. */
export const EMAIL_MODELS = {
  ...Object.fromEntries(
    Object.entries(TRANSACTIONAL).map(([name, model]) => [
      name,
      { ...model, event: `transactional.${name}` },
    ]),
  ),
  ...Object.fromEntries(
    Object.entries(CAMPAIGNS).map(([name, model]) => [name, { ...model, isCampaign: true }]),
  ),
} as Readonly<Record<DefaultEmailName, EmailModel>>;
