/** Every transactional email of Moduler. */
export const EMAIL_TEMPLATES = [
  "order_placed",
  "order_preparing",
  "order_shipped",
  "order_delivered",
  "order_cancelled",
  "order_refunded",
  "withdrawal_acknowledged",
  "privacy_confirm",
  "customer_sign_in",
  "affiliate_sign_in",
  "affiliate_payout_method_missing",
  "affiliate_payout_method_changed",
  "subscription_renewal_notice",
  "subscription_last_delivery",
  "subscription_payment_failed",
  "subscription_paused",
  "subscription_postponed",
  "subscription_cancelled",
  "contact_message",
  "operator_alert",
  "operator_password_reset",
  "operator_invite",
] as const;
export type EmailTemplate = (typeof EMAIL_TEMPLATES)[number];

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

/** A list shown under the text of an email. */
export type EmailBlock = "items" | "trackings" | "withdrawn_items";

/** What an email needs besides its words, which are in `@modulerjs/languages`. */
export interface EmailModel {
  /** The event that sends the email. */
  event: string;
  /** Property that holds the address of the button; the store itself by default. */
  link?: string;
  /** The parts shown under the text. */
  blocks?: readonly EmailBlock[];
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
  subscription_last_delivery: subscription,
  subscription_payment_failed: subscription,
  subscription_paused: subscription,
  subscription_postponed: subscription,
  subscription_cancelled: subscription,
  contact_message: { replyTo: "reply_to" },
  operator_alert: {},
  operator_password_reset: { link: "reset_url" },
  operator_invite: { link: "invite_url" },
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
