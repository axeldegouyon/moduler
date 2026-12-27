import { defineModule, z } from "@modulerjs/config";

/** What PayPal's button receives. */
export interface PayPalBrowserSettings {
  clientId: string;
}

const HOSTS = ["https://*.paypal.com", "https://*.paypalobjects.com", "https://*.venmo.com"];

/** PayPal, with Pay Later where PayPal offers it. */
export const paypal = defineModule({
  family: "payment",
  name: "paypal",
  title: "PayPal",
  settings: z.strictObject({
    clientId: z.string().min(1),
    environment: z.enum(["sandbox", "live"]),
    /** The webhook that tells the store what happens to its payments. */
    webhookId: z.string().min(1),
    /** The webhook of the payouts, for a store that pays its affiliates with PayPal. */
    payoutsWebhookId: z.string().min(1).optional(),
  }),
  secrets: ["clientSecret"],
  methods: ["PayPal"],
  origins: () => ({ script: HOSTS, style: HOSTS, connect: HOSTS, image: HOSTS, frame: HOSTS }),
  forBrowser: ({ clientId }) => ({ clientId }) satisfies PayPalBrowserSettings,
});

export default paypal;
