import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "zod";
import { parseInput, shortText } from "../../../../../lib/http";
import { getRuntime } from "../../../../../runtime";

const schema = z.strictObject({
  claim_text: shortText.optional(),
  evidence_ref: shortText.nullish(),
});

/** Edit a claim, which then needs a new approval. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  await (
    await getRuntime(req.scope)
  ).productInfo.editClaim(req.params.id, parseInput(schema, req.body));
  res.sendStatus(204);
}

/** Delete a claim. */
export async function DELETE(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  await (await getRuntime(req.scope)).productInfo.deleteApprovedClaims(req.params.id);
  res.sendStatus(204);
}
