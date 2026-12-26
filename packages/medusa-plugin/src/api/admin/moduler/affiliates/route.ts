import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "zod";
import { emailText, parseInput, shortText } from "../../../../lib/http";
import { getRuntime } from "../../../../runtime";

const schema = z.strictObject({
  handle: z.string().regex(/^[a-z0-9-]{2,64}$/),
  display_name: shortText,
  contact_email: emailText.toLowerCase(),
  commission_rate: z.number().min(0).max(1).optional(),
  status: z.enum(["ACTIVE", "PAUSED", "CLOSED"]).optional(),
  /** Codes of Medusa promotions that belong to the affiliate. */
  codes: z.array(z.string().trim().min(1).max(64)).max(20).optional(),
});

/** List the affiliates with their codes and what they are owed. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  res.json({ affiliates: await (await getRuntime(req.scope)).affiliateDesk.list() });
}

/** Register an affiliate. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const id = await (await getRuntime(req.scope)).affiliateDesk.create(parseInput(schema, req.body));
  res.status(201).json({ id });
}
