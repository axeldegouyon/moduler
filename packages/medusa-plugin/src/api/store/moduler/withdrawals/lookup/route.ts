import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { z } from "zod";
import { emailText, parseInput, tokenText } from "../../../../../lib/http";
import { getRuntime } from "../../../../../runtime";

const schema = z.union([
  z.strictObject({ token: tokenText }),
  z.strictObject({ order_number: z.coerce.number().int().positive(), email: emailText }),
]);

/** Open the withdrawal form of an order. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const body = parseInput(schema, req.body);
  const { orderStatus, withdrawals } = await getRuntime(req.scope);
  const token =
    "token" in body
      ? body.token
      : (await orderStatus.findByNumber(body.order_number, body.email))?.withdrawal.token;
  const form = token ? await withdrawals.open(token) : null;
  if (!form) throw new MedusaError(MedusaError.Types.NOT_FOUND, "No order matches");
  res.json({ withdrawal: { ...form, token } });
}
