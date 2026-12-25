import { defineIntegration, secretName, z } from "@modulerjs/config";

/** What PayPal's button receives. */
export interface PayPalBrowserSettings {
  clientId: string;
}

const HOSTS = ["https://*.paypal.com", "https://*.paypalobjects.com", "https://*.venmo.com"];

/** PayPal, with Pay Later where PayPal offers it. */
export const paypal = defineIntegration({
  family: "payments",
  name: "paypal",
  settings: z.strictObject({
    clientId: z.string().min(1),
    environment: z.enum(["sandbox", "live"]),
    secretEnv: secretName.default("PAYPAL_CLIENT_SECRET"),
    webhookIdEnv: secretName.default("PAYPAL_WEBHOOK_ID"),
  }),
  secrets: ({ secretEnv, webhookIdEnv }) => [secretEnv, webhookIdEnv],
  origins: () => ({ script: HOSTS, style: HOSTS, connect: HOSTS, image: HOSTS, frame: HOSTS }),
  forBrowser: ({ clientId }) => ({ clientId }) satisfies PayPalBrowserSettings,
});
