const { defineStoreConfig } = require("@modulerjs/config");
const { paypal } = require("@modulerjs/integration-payment-paypal");

/** A neutral store used only by the integration tests. */
module.exports = defineStoreConfig(
  {
    identity: {
      id: "sample-store",
      name: "Sample Store",
      domain: "localhost:8000",
      supportEmail: "support@example.com",
      legalEntity: { name: "Sample Company", address: "1 Example Street, Paris", country: "fr" },
    },
    defaultRegion: "fr",
    defaultLocale: "en",
    locales: ["en", "fr"],
    regions: [
      {
        id: "fr",
        name: "France",
        currency: "eur",
        countries: ["fr"],
        defaultLocale: "fr",
        vatRates: { fr: 20 },
        paymentProviders: ["system", "stripe"],
      },
      {
        id: "be",
        name: "Belgium",
        currency: "eur",
        countries: ["be"],
        defaultLocale: "fr",
        vatRates: { be: 21 },
        paymentProviders: ["system", "stripe"],
      },
    ],
    payments: {
      stripe: { publishableKey: "pk_test_sample" },
      paypal: { clientId: "sample-client", environment: "sandbox" },
    },
    supplier: { adapterKey: "sandbox", name: "Sandbox", shipFromCountry: "fr" },
    shipping: {
      price: { type: "markup", fixed: 1 },
      freeOver: { eur: 100 },
      packagingAllowanceG: 100,
    },
    affiliates: { payouts: { providers: ["PAYPAL", "STRIPE"], minimumAmount: 1 } },
    subscriptions: { discountPercent: 10 },
    lifecycle: { couponTemplates: { cartAbandoned: "COMEBACK" } },
    retention: { orders: { automatic: true, years: 10 } },
    flags: { affiliates: true, subscriptions: true, oneClickBuy: true },
    security: { requestsPerMinute: Number(process.env.TEST_RATE_LIMIT) },
  },
  [paypal],
);
