import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { actorId } from "../../../../../../lib/http";
import { getRuntime } from "../../../../../../runtime";

/** Approve a claim that has evidence. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  await (await getRuntime(req.scope)).productInfo.approveClaim(req.params.id, actorId(req));
  res.sendStatus(204);
}
