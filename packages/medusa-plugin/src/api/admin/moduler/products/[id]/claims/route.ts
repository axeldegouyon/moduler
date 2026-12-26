import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { localeSchema } from "@modulerjs/config";
import { z } from "zod";
import { parseInput, shortText } from "../../../../../../lib/http";
import { getRuntime } from "../../../../../../runtime";

const schema = z.strictObject({
  locale: localeSchema,
  claim_text: shortText,
  evidence_ref: shortText.nullish(),
});

/** Add a claim, shown once it is approved. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const body = parseInput(schema, req.body);
  const claim = await (
    await getRuntime(req.scope)
  ).productInfo.createApprovedClaims({
    product_id: req.params.id,
    ...body,
  });
  res.status(201).json({ claim });
}
