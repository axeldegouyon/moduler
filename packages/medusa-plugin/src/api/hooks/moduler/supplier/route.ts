import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { getRuntime } from "../../../../runtime";

/**
 * Receive a supplier's callback; it is verified, then processed once. The signature tells which
 * supplier calls, and a former one still does for the orders they have.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { suppliers, supply, eventStore, status } = await getRuntime(req.scope);
  const rawBody = (req as MedusaRequest & { rawBody?: Buffer }).rawBody?.toString("utf8") ?? "";
  const headers = req.headers as Record<string, string | undefined>;
  for (const supplier of await supply.listSuppliers()) {
    if (!suppliers.canCall(supplier)) continue;
    const callback = suppliers.gateway(supplier).verifyCallback(rawBody, headers);
    if (!callback) continue;
    await eventStore.processWebhookOnce(
      supplier.adapter_key,
      callback.externalEventId,
      async () => {
        await status.onSupplierUpdate(supplier.id, callback.supplierRef);
      },
    );
    res.sendStatus(200);
    return;
  }
  res.sendStatus(401);
}
