import { defineModule, z } from "@modulerjs/config";

/** What Stripe's form receives. */
export interface StripeBrowserSettings {
  publishableKey: string;
  configuration: string | null;
}

const STRIPE = ["https://js.stripe.com", "https://*.js.stripe.com"];
/** Link, the wallet of Stripe that its payment form offers. */
const LINK = ["https://link.com", "https://*.link.com"];

/** Stripe: cards, wallets and local methods. */
export const stripe = defineModule({
  family: "payment",
  name: "stripe",
  title: "Stripe",
  settings: z.strictObject({
    publishableKey: z.string().regex(/^pk_(test|live)_/, "must be a Stripe publishable key"),
    /** The list of payment methods to offer, when the account has several. */
    paymentMethodConfiguration: z.string().min(1).optional(),
  }),
  secrets: ["secretKey", "webhookSecret"],
  /** Of the webhook of Stripe Connect, for a store that pays its affiliates with Stripe. */
  optionalSecrets: ["connectWebhookSecret"],
  methods: ["Visa", "Mastercard", "Apple Pay", "Google Pay"],
  origins: () => ({
    script: STRIPE,
    frame: [...STRIPE, "https://hooks.stripe.com", ...LINK],
    image: ["https://*.stripe.com", "https://*.link.com"],
    connect: ["https://api.stripe.com", ...LINK],
  }),
  forBrowser: ({ publishableKey, paymentMethodConfiguration = null }) =>
    ({ publishableKey, configuration: paymentMethodConfiguration }) satisfies StripeBrowserSettings,
});

export default stripe;
