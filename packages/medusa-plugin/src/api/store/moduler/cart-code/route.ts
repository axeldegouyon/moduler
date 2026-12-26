import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "zod";
import { idText, parseInput } from "../../../../lib/http";
import { getRuntime } from "../../../../runtime";

const schema = z.strictObject({
  cart_id: idText,
  /** Empty to remove the current code. */
  code: z.string().trim().max(64),
});

/** Apply a code to a cart, or say why it is refused. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { cart_id, code } = parseInput(schema, req.body);
  const { cartCodes } = await getRuntime(req.scope);
  if (!code) {
    await cartCodes.clear(cart_id);
    res.json({ applied: false, reason: null });
    return;
  }
  const reason = await cartCodes.apply(cart_id, code);
  res.json({ applied: reason === null, reason });
}
