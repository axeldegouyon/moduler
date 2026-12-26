import { settingsOf, type BaseConfig } from "@modulerjs/config";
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
  config: BaseConfig,
  env: Readonly<Record<string, string | undefined>>,
): ReadonlyMap<PayoutProvider, AffiliatePayoutGateway> {
  const { payments } = config;
  const gateways: AffiliatePayoutGateway[] = [];
  for (const provider of payments.payoutProviders) {
    if (provider === "PAYPAL") {
      const { clientId, environment } = settingsOf(config, paypal);
      const client = new PayPalClient({
        clientId,
        clientSecret: env.PAYPAL_CLIENT_SECRET!,
        environment,
      });
      gateways.push(new PayPalPayoutsGateway(client, env.PAYPAL_PAYOUTS_WEBHOOK_ID!));
    }
    if (provider === "STRIPE" && payments.stripe) {
      gateways.push(
        new StripeConnectGateway({
          apiKey: env.STRIPE_API_KEY!,
          webhookSecret: env.STRIPE_CONNECT_WEBHOOK_SECRET!,
        }),
      );
    }
  }
  return new Map(gateways.map((gateway) => [gateway.provider, gateway]));
}
