import { settingsOf, type StoreConfig } from "@modulerjs/config";
import { paypal } from "@modulerjs/integration-payment-paypal";
import { PayPalClient } from "@modulerjs/integration-payment-paypal/server";
import { PayPalPayoutsGateway } from "../../adapters/paypal-payouts";
import { StripeConnectGateway } from "../../adapters/stripe-connect";
import type { AffiliatePayoutGateway, PayoutProvider } from "./ports";

/**
 * Build the payout providers the store enabled.
 *
 * @param config The store config.
 * @param env Where secrets are read.
 * @returns The gateways, by provider.
 */
export function createPayoutGateways(
  config: StoreConfig,
  env: Readonly<Record<string, string | undefined>>,
): ReadonlyMap<PayoutProvider, AffiliatePayoutGateway> {
  const { payments, affiliates } = config;
  const gateways: AffiliatePayoutGateway[] = [];
  for (const provider of affiliates.payouts.providers) {
    if (provider === "PAYPAL") {
      const { clientId, environment, secretEnv } = settingsOf(config, paypal);
      const client = new PayPalClient({
        clientId,
        clientSecret: env[secretEnv]!,
        environment,
      });
      gateways.push(new PayPalPayoutsGateway(client, env.PAYPAL_PAYOUTS_WEBHOOK_ID!));
    }
    if (provider === "STRIPE" && payments.stripe) {
      gateways.push(
        new StripeConnectGateway({
          apiKey: env[payments.stripe.secretKeyEnv]!,
          webhookSecret: env.STRIPE_CONNECT_WEBHOOK_SECRET!,
        }),
      );
    }
  }
  return new Map(gateways.map((gateway) => [gateway.provider, gateway]));
}
