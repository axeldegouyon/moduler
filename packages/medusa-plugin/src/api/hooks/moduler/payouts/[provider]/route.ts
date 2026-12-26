import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import type { PayoutProvider } from "../../../../../services/payouts/ports";
import { getRuntime } from "../../../../../runtime";

/** Receive a payout provider's webhook; it is verified, then processed once. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { payoutGateways, payouts, eventStore } = await getRuntime(req.scope);
  const provider = req.params.provider.toUpperCase() as PayoutProvider;
  const rawBody = (req as MedusaRequest & { rawBody?: Buffer }).rawBody?.toString("utf8") ?? "";
  const webhook = await payoutGateways.get(provider)?.verifyWebhook(rawBody, req.headers);
  if (!webhook) {
    res.sendStatus(401);
    return;
  }
  await eventStore.processWebhookOnce(`payout:${provider}`, webhook.externalEventId, () =>
    payouts.onWebhook(provider, webhook),
  );
  res.sendStatus(200);
}
