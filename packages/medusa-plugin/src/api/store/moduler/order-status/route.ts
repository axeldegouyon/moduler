import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { z } from "zod";
import { emailText, parseInput, tokenText } from "../../../../lib/http";
import { getRuntime } from "../../../../runtime";

const schema = z.union([
  z.strictObject({ token: tokenText }),
  z.strictObject({ order_number: z.coerce.number().int().positive(), email: emailText }),
]);

/** Show where an order is, from the link of an email or from its number and email. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const body = parseInput(schema, req.body);
  const { orderStatus } = await getRuntime(req.scope);
  const order =
    "token" in body
      ? await orderStatus.findByToken(body.token)
      : await orderStatus.findByNumber(body.order_number, body.email);
  if (!order) throw new MedusaError(MedusaError.Types.NOT_FOUND, "No order matches");
  res.json({ order });
}
