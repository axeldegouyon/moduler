import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { subjectIdSchema } from "@modulerjs/config";
import { z } from "zod";
import { idText, parseInput } from "../../../../lib/http";
import { getRuntime } from "../../../../runtime";

const schema = z.strictObject({
  cart_id: idText,
  handle: z.string().regex(/^[a-z0-9-]{1,64}$/),
  subject_id: subjectIdSchema,
});

/** Credit a cart to the affiliate whose link was followed, only with marketing consent. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { cart_id, handle, subject_id } = parseInput(schema, req.body);
  const { affiliates, consent, config } = await getRuntime(req.scope);
  const consented = await consent.allows({ subjectId: subject_id }, "MARKETING");
  if (config.flags.affiliates && consented) {
    const [affiliate] = await affiliates.listAffiliates({ handle, status: "ACTIVE" });
    if (affiliate) await affiliates.attributeCart(cart_id, affiliate.id, "LINK");
  }
  // The same answer in every case, so that handles cannot be listed.
  res.sendStatus(204);
}
