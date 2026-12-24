import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { getRuntime } from "../../../../runtime";

/** Receive a supplier's callback; it is verified, then processed once. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { gateways, config, eventStore, status } = getRuntime(req.scope);
  const { adapterKey } = config.supplier;
  const rawBody = (req as MedusaRequest & { rawBody?: Buffer }).rawBody?.toString("utf8") ?? "";
  const callback = gateways
    .forKey(adapterKey)
    .verifyCallback(rawBody, req.headers as Record<string, string | undefined>);
  if (!callback) {
    res.sendStatus(401);
    return;
  }
  await eventStore.processWebhookOnce(adapterKey, callback.externalEventId, async () => {
    await status.onSupplierUpdate(callback.supplierRef);
  });
  res.sendStatus(200);
}
