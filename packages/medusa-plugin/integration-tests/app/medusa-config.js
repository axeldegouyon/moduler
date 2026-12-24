const { defineConfig } = require("@medusajs/framework/utils");
const { SandboxSupplierAdapter } = require("@moduler/supplier-testkit");
const { modulerMedusaConfig } = require("@moduler/medusa-plugin/config/medusa");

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
    paymentProviders: [{ resolve: require.resolve("./fake-stripe"), id: "stripe" }],
    env: {
      ...process.env,
      LOG_LEVEL: process.env.TEST_LOG_LEVEL ?? "error",
      DISABLE_ADMIN: "true",
    },
  }),
);
