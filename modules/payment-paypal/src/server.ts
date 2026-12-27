import { defineServer } from "@modulerjs/config";
import { PayPalClient } from "./client.ts";
import { PayPalDisputes } from "./disputes.ts";
import paypal from "./index.ts";
import { PayPalPayoutsGateway } from "./payouts.ts";
import { PayPalProviderService } from "./service.ts";

export { PayPalClient, PayPalError } from "./client.ts";
export { PayPalProviderService } from "./service.ts";

export default defineServer(paypal, ({ settings, secrets }) => {
  const { clientId, environment, webhookId, payoutsWebhookId } = settings;
  const credentials = { clientId, environment, clientSecret: secrets.clientSecret! };
  const client = new PayPalClient(credentials);
  return {
    createProvider: (cradle) => new PayPalProviderService(cradle, { ...credentials, webhookId }),
    disputes: new PayPalDisputes(client, { webhookId, environment }),
    ...(payoutsWebhookId && { payouts: new PayPalPayoutsGateway(client, payoutsWebhookId) }),
  };
});
