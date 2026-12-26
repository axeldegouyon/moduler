import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "zod";
import { actorId, parseInput, shortText } from "../../../../../../lib/http";
import { getRuntime } from "../../../../../../runtime";

const schema = z.strictObject({ supplier_ref: shortText });

/** Record an order placed by hand in the supplier's portal. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { supplier_ref } = parseInput(schema, req.body);
  await (
    await getRuntime(req.scope)
  ).routing.markPlacedByHand(req.params.id, supplier_ref, actorId(req));
  res.sendStatus(204);
}
