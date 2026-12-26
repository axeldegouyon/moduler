import { type PaymentContext, type PaymentProviderModule, settingsOf } from "@modulerjs/config";
import { paypal } from "./index.js";
import type { PayPalOptions } from "./provider.js";

export * from "./client.js";

/**
 * Declare PayPal's provider to Medusa.
 *
 * @param context The store config, and the environment that holds the secrets.
 * @returns The provider, with the store's account.
 * @throws {Error} If the store does not use PayPal.
 */
export function paypalPayments({ config, env }: PaymentContext): PaymentProviderModule {
  const { clientId, environment } = settingsOf(config, paypal);
  return {
    resolve: "@modulerjs/integration-payment-paypal/provider",
    options: {
      clientId,
      environment,
      clientSecret: env.PAYPAL_CLIENT_SECRET!,
      webhookId: env.PAYPAL_WEBHOOK_ID!,
    } satisfies PayPalOptions,
  };
}
