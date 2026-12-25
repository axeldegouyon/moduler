const { defineConfig } = require("@medusajs/framework/utils");
const { SandboxSupplierAdapter } = require("@modulerjs/supplier-testkit");
const { paypalPayments } = require("@modulerjs/integration-payment-paypal/server");
const { modulerMedusaConfig } = require("@modulerjs/medusa-plugin/config/medusa");

const { DB_HOST, DB_PORT = "5432", DB_USERNAME, DB_PASSWORD, DB_TEMP_NAME } = process.env;
process.env.DATABASE_URL = `postgres://${DB_USERNAME}:${DB_PASSWORD}@${DB_HOST}:${DB_PORT}/${DB_TEMP_NAME}`;

/** Shared with the tests, which move its clock and make it fail. */
globalThis.sandboxClock ??= { now: new Date() };
globalThis.sandbox ??= new SandboxSupplierAdapter({
  callbackSecret: "sandbox-callback-secret",
  catalog: [
    { supplierSku: "S-MUG", unitCost: { amount: 4, currencyCode: "eur" }, stock: 50 },
    { supplierSku: "S-BOWL", unitCost: { amount: 6, currencyCode: "eur" }, stock: 20 },
  ],
  now: () => globalThis.sandboxClock.now,
});

module.exports = defineConfig(
  modulerMedusaConfig({
    config: require("./store.config"),
    supplierAdapters: { sandbox: () => globalThis.sandbox },
    integrations: {
      payments: {
        stripe: () => ({ resolve: require.resolve("./fake-stripe") }),
        paypal: paypalPayments,
      },
    },
    env: {
      ...process.env,
      LOG_LEVEL: process.env.TEST_LOG_LEVEL ?? "error",
      DISABLE_ADMIN: "true",
    },
  }),
);
