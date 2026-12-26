import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "zod";
import { actorId, idText, parseInput } from "../../../../../lib/http";
import { getRuntime } from "../../../../../runtime";

const schema = z.strictObject({
  cart_id: idText,
  variant_id: idText,
  quantity: z.number().int().min(1).max(100),
  interval_days: z.number().int().positive(),
});

/** Add a product to the cart as a subscription. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const body = parseInput(schema, req.body);
  await (
    await getRuntime(req.scope)
  ).subscriptions.addToCart(actorId(req), {
    cartId: body.cart_id,
    variantId: body.variant_id,
    quantity: body.quantity,
    intervalDays: body.interval_days,
  });
  res.sendStatus(204);
}
