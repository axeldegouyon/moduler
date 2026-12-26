import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { actorId } from "../../../../../lib/http";
import { getRuntime } from "../../../../../runtime";

/** Show the signed-in affiliate their codes, commissions and payouts. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  res.json(await (await getRuntime(req.scope)).portal.describe(actorId(req)));
}
