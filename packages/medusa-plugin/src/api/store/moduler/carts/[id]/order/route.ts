import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";
import { describeOrder } from "../../../../../../lib/order-reference";

/** Describe the order a cart became, for the page that thanks the customer. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { data } = await req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "order_cart",
    fields: ["order_id", "cart_id"],
    filters: { cart_id: req.params.id },
  });
  const [link] = data as { order_id: string }[];
  if (!link) throw new MedusaError(MedusaError.Types.NOT_FOUND, "This cart has no order");
  res.json({ order: await describeOrder(req.scope, link.order_id, req.params.id) });
}
