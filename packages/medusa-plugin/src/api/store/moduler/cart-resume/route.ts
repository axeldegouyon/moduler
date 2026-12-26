import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import { z } from "zod";
import { parseInput, tokenText } from "../../../../lib/http";
import { getRuntime } from "../../../../runtime";

const schema = z.strictObject({ token: tokenText });

/** Find the cart of a reminder email. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { token } = parseInput(schema, req.body);
  const cartId = (await getRuntime(req.scope)).links.verify("cart-resume", token);
  const [cart] = cartId ? await req.scope.resolve(Modules.CART).listCarts({ id: cartId }) : [];
  if (!cart || cart.completed_at) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "This cart is not open any more");
  }
  res.json({ cart_id: cart.id });
}
