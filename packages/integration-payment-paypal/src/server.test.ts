import { settingsOf, type StoreConfig } from "@modulerjs/config";
import { expect, it } from "vitest";
import { paypal } from "./index.js";
import { paypalPayments } from "./server.js";

it("declares the provider with the settings and the secrets of the store", () => {
  const settings = paypal.settings.parse({ clientId: "client", environment: "live" });
  const config = {
    integrations: [{ family: "payments", name: "paypal", settings }],
  } as unknown as StoreConfig;
  const env = { PAYPAL_CLIENT_SECRET: "secret", PAYPAL_WEBHOOK_ID: "hook" };
  expect(paypalPayments({ config, env })).toEqual({
    resolve: "@modulerjs/integration-payment-paypal/provider",
    options: {
      clientId: "client",
      environment: "live",
      clientSecret: "secret",
      webhookId: "hook",
    },
  });
  // The browser gets the public id, and nothing about the secrets.
  expect(paypal.forBrowser!(settingsOf(config, paypal))).toEqual({ clientId: "client" });
});
