import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { getRuntime } from "../../../../../../runtime";

/** Send a signed test event. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  res.json(await (await getRuntime(req.scope)).webhookEndpoints.sendTest(req.params.id));
}
