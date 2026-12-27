import { defineStoreConfig } from "@modulerjs/config";
import { integrations } from "@store/settings/integrations";

/**
 * What goes with the code of the store, read by the backend and the storefront: a change needs a
 * new version of the store. The rest has one place of its own:
 *
 * - the name, the prices of shipping, the features and every other setting are in the admin;
 * - the suppliers are in the admin too;
 * - the services the store uses, their accounts and the secrets are in `.env`.
 */
export default defineStoreConfig(
  {
    // Names the store in the tools that several stores share. Choose it once.
    id: "sample-store",
    // The folder of `themes/` that draws the shop and the emails.
    theme: "linen",
    defaultLocale: "en",
    // Keep the languages you can answer customers in. Add `fr-BE` to sell in French to Belgium:
    // the country chooses the region.
    locales: ["en", "fr", "es", "de"],
    defaultRegion: "eu",
    regions: [
      {
        id: "eu",
        name: "Europe",
        currency: "eur",
        countries: ["fr", "be", "de", "es", "it", "nl"],
        defaultLocale: "en",
        vatRates: { fr: 20, be: 21, de: 19, es: 21, it: 22, nl: 21 },
      },
    ],
    // Optional limits, with their defaults:
    // security: { requestsPerMinute: 30, customerSessionDays: 30, affiliateSessionDays: 1,
    //   adminPasswordLength: 12, webhookMaxFailures: 50 },
    // cache: { catalog: false, catalogSeconds: 300 }, // needs Redis
  },
  integrations,
);
