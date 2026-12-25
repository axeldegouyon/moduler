import { defineIntegration, secretName, z } from "@modulerjs/config";

/** What Meta's script receives. */
export interface MetaBrowserSettings {
  pixelId: string;
}

/** Meta's name for each event it receives; no other event is ever sent. */
export const META_EVENTS = {
  "product.viewed": "ViewContent",
  "cart.updated": "AddToCart",
  "checkout.started": "InitiateCheckout",
  "order.placed": "Purchase",
} as const;

/** Meta's Pixel and Conversions API. Both send each event with the same id, and Meta counts one. */
export const meta = defineIntegration({
  family: "analytics",
  name: "meta",
  settings: z.strictObject({
    pixelId: z.string().regex(/^\d+$/, "must be the number of the pixel"),
    /** Version of Meta's API, such as `v27.0`; Meta retires each one after about two years. */
    apiVersion: z
      .string()
      .regex(/^v\d+\.\d+$/)
      .default("v27.0"),
    /** Shows the server's events in Meta's test tool. Remove it once the test is over. */
    testEventCode: z.string().min(1).optional(),
    accessTokenEnv: secretName.default("META_CAPI_ACCESS_TOKEN"),
  }),
  secrets: ({ accessTokenEnv }) => [accessTokenEnv],
  purposes: () => ["MARKETING"],
  receivesEvents: true,
  origins: () => ({
    script: ["https://connect.facebook.net"],
    connect: ["https://connect.facebook.net", "https://www.facebook.com"],
    image: ["https://www.facebook.com"],
  }),
  forBrowser: ({ pixelId }) => ({ pixelId }) satisfies MetaBrowserSettings,
});
