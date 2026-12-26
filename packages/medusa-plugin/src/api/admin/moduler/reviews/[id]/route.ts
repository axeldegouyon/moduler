import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "zod";
import { actorId, parseInput } from "../../../../../lib/http";
import { getRuntime } from "../../../../../runtime";

const schema = z.strictObject({ decision: z.enum(["PUBLISHED", "REJECTED"]) });

/** Publish or reject a review. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { decision } = parseInput(schema, req.body);
  await (await getRuntime(req.scope)).reviews.moderate(req.params.id, decision, actorId(req));
  res.sendStatus(204);
}

/** Delete a review and its photos. */
export async function DELETE(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  await (await getRuntime(req.scope)).reviewDesk.remove([req.params.id]);
  res.sendStatus(204);
}
