import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { actorId } from "../../../../../lib/http";
import { getRuntime } from "../../../../../runtime";

/** Remove a saved card, at Stripe. */
export async function DELETE(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  await (await getRuntime(req.scope)).cards.remove(actorId(req), req.params.id);
  res.sendStatus(204);
}
