import { type AdapterFactory, type PaymentProviderModule, settingsOf } from "@modulerjs/config";
import { paypal } from "./index.js";
import type { PayPalOptions } from "./provider.js";

export * from "./client.js";

/** Declares PayPal's provider to Medusa, with the settings and the secrets of the store. */
export const paypalPayments: AdapterFactory<PaymentProviderModule> = ({ config, env }) => {
  const { clientId, environment, secretEnv, webhookIdEnv } = settingsOf(config, paypal);
  return {
    resolve: "@modulerjs/integration-payment-paypal/provider",
    options: {
      clientId,
      environment,
      clientSecret: env[secretEnv]!,
      webhookId: env[webhookIdEnv]!,
    } satisfies PayPalOptions,
  };
};
