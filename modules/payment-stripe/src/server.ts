import { defineServer } from "@modulerjs/config";
// Medusa's package has one class per payment method; this one offers them all in one form.
import { StripeProviderService } from "@medusajs/payment-stripe/dist/services/index.js";
import { StripeDisputes } from "./disputes.ts";
import stripe from "./index.ts";
import { StripeConnectGateway } from "./payouts.ts";

export { StripeDisputes } from "./disputes.ts";
export { StripeConnectGateway } from "./payouts.ts";

export default defineServer(stripe, ({ settings, secrets }) => {
  const { secretKey, webhookSecret, connectWebhookSecret } = secrets;
  const apiKey = secretKey!;
  return {
    createProvider: (cradle) =>
      new StripeProviderService(cradle, {
        apiKey,
        webhookSecret,
        automaticPaymentMethods: true,
        capture: true,
        paymentMethodConfiguration: settings.paymentMethodConfiguration,
      }),
    disputes: new StripeDisputes({ apiKey, webhookSecret: webhookSecret! }),
    ...(connectWebhookSecret && {
      payouts: new StripeConnectGateway({ apiKey, webhookSecret: connectWebhookSecret }),
    }),
  };
});
