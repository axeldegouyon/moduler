import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { z } from "zod";
import { emailText, idText, parseInput, shortText, tokenText } from "../../../../lib/http";
import { getRuntime } from "../../../../runtime";

const schema = z.strictObject({
  token: tokenText,
  name: shortText,
  email: emailText,
  items: z
    .array(z.strictObject({ id: idText, quantity: z.number().int().positive() }))
    .max(100)
    .optional(),
});

/** Submit a withdrawal confirmed by the customer. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { token, name, email, items } = parseInput(schema, req.body);
  const result = await (
    await getRuntime(req.scope)
  ).withdrawals.submit(token, {
    customerName: name,
    confirmationEmail: email,
    items,
  });
  if (!result) throw new MedusaError(MedusaError.Types.NOT_FOUND, "No order matches");
  res.status(201).json({ submitted_at: result.submittedAt.toISOString() });
}
