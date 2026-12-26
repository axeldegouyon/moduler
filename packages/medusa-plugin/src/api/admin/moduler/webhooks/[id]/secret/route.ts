import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { actorId } from "../../../../../../lib/http";
import { getRuntime } from "../../../../../../runtime";

/** Replace the secret of an endpoint; the new one is shown only in this answer. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { webhookEndpoints } = await getRuntime(req.scope);
  res.json({ secret: await webhookEndpoints.rotateSecret(req.params.id, actorId(req)) });
}
