import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { getRuntime } from "../../../../../../runtime";

/** Send a delivery again. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  await (await getRuntime(req.scope)).eventStore.resendDelivery(req.params.id);
  res.sendStatus(204);
}
