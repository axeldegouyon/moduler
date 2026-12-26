const { defineStoreConfig } = require("@modulerjs/config");
const { paypal } = require("@modulerjs/integration-payment-paypal");

const region = { currency: "eur", defaultLocale: "fr" };

/** A neutral store used only by the integration tests. */
module.exports = defineStoreConfig(
  {
    id: "sample-store",
    defaultRegion: "fr",
    defaultLocale: "en",
    locales: ["en", "fr"],
    regions: [
      { ...region, id: "fr", name: "France", countries: ["fr"], vatRates: { fr: 20 } },
      { ...region, id: "be", name: "Belgium", countries: ["be"], vatRates: { be: 21 } },
    ],
    security: { requestsPerMinute: Number(process.env.TEST_RATE_LIMIT) },
  },
  [paypal],
  {
    STORE_DOMAIN: "localhost:8000",
    STORE_PAYMENTS_PROVIDERS: "system,stripe",
    STORE_PAYMENTS_PAYOUT_PROVIDERS: "PAYPAL,STRIPE",
    STORE_PAYMENTS_STRIPE_PUBLISHABLE_KEY: "pk_test_sample",
    STORE_PAYMENTS_PAYPAL_CLIENT_ID: "sample-client",
    STORE_PAYMENTS_PAYPAL_ENVIRONMENT: "sandbox",
  },
);
