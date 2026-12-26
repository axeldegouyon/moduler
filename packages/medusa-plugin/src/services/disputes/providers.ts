import { type BaseConfig, settingsOf } from "@modulerjs/config";
import { paypal } from "@modulerjs/integration-payment-paypal";
import { PayPalClient } from "@modulerjs/integration-payment-paypal/server";
import { PayPalDisputes } from "../../adapters/paypal-disputes";
import { StripeDisputes } from "../../adapters/stripe-disputes";
import type { DisputeProvider } from "./ports";

/**
 * Build the readers of disputes, one per payment provider the store uses.
 *
 * @param config The store config.
 * @param env Where secrets are read.
 * @returns The readers.
 */
export function createDisputeProviders(
  config: BaseConfig,
  env: Readonly<Record<string, string | undefined>>,
): DisputeProvider[] {
  const providers: DisputeProvider[] = [];
  if (config.payments.stripe && env.STRIPE_WEBHOOK_SECRET) {
    providers.push(
      new StripeDisputes({
        webhookSecret: env.STRIPE_WEBHOOK_SECRET,
        apiKey: env.STRIPE_API_KEY ?? "",
      }),
    );
  }
  if (env.PAYPAL_WEBHOOK_ID && env.PAYPAL_CLIENT_SECRET) {
    const { clientId, environment } = settingsOf(config, paypal);
    const client = new PayPalClient({
      clientId,
      clientSecret: env.PAYPAL_CLIENT_SECRET,
      environment,
    });
    providers.push(new PayPalDisputes(client, { webhookId: env.PAYPAL_WEBHOOK_ID, environment }));
  }
  return providers;
}
