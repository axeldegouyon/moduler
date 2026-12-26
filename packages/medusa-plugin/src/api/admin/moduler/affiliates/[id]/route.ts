import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "zod";
import { emailText, parseInput, shortText } from "../../../../../lib/http";
import { getRuntime } from "../../../../../runtime";

const schema = z.strictObject({
  handle: z
    .string()
    .regex(/^[a-z0-9-]{2,64}$/)
    .optional(),
  display_name: shortText.optional(),
  contact_email: emailText.toLowerCase().optional(),
  commission_rate: z.number().min(0).max(1).optional(),
  status: z.enum(["ACTIVE", "PAUSED", "CLOSED"]).optional(),
  /** Codes of Medusa promotions that belong to the affiliate. */
  codes: z.array(z.string().trim().min(1).max(64)).max(20).optional(),
});

/** Change an affiliate. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  await (
    await getRuntime(req.scope)
  ).affiliateDesk.update(req.params.id, parseInput(schema, req.body));
  res.sendStatus(204);
}
