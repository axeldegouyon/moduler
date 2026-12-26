import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { getRuntime } from "../../../../../../runtime";

/** Send the next orders to a supplier, once it can deliver what the store sells. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  await (await getRuntime(req.scope)).supplierDesk.activate(req.params.id);
  res.sendStatus(204);
}
