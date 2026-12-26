import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";
import { listShippingOptionsForCartWithPricingWorkflow } from "@medusajs/medusa/core-flows";
import { getRuntime } from "../../../../../../runtime";

/** List the ways to ship a cart, cheapest first, with their price and delivery dates. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { data } = await req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "cart",
    fields: [
      "currency_code",
      "item_total",
      "items.quantity",
      "items.variant.weight",
      "shipping_address.country_code",
    ],
    filters: { id: req.params.id },
  });
  const [cart] = data as unknown as {
    currency_code: string;
    item_total: unknown;
    items: { quantity: unknown; variant: { weight: number | null } | null }[];
    shipping_address: { country_code: string | null } | null;
  }[];
  if (!cart) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Unknown cart");
  const [{ result }, quotes] = await Promise.all([
    listShippingOptionsForCartWithPricingWorkflow(req.scope).run({
      input: { cart_id: req.params.id },
    }),
    (await getRuntime(req.scope)).quotes.availableMethods({
      countryCode: cart.shipping_address?.country_code ?? "",
      currencyCode: cart.currency_code,
      weightG: cart.items.reduce(
        (sum, item) => sum + (item.variant?.weight ?? 0) * Number(item.quantity),
        0,
      ),
      total: Number(cart.item_total),
    }),
  ]);
  const options = result as unknown as {
    id: string;
    name: string;
    data: { method_code?: string } | null;
    calculated_price?: { calculated_amount: unknown } | null;
  }[];
  const offers = options.flatMap((option) => {
    const quote = quotes.find((entry) => entry.methodCode === option.data?.method_code);
    if (!quote || !option.calculated_price) return [];
    return {
      id: option.id,
      name: option.name,
      price: Number(option.calculated_price.calculated_amount),
      currency_code: cart.currency_code,
      from: quote.estimate.from,
      to: quote.estimate.to,
    };
  });
  res.json({ options: offers.sort((a, b) => a.price - b.price) });
}
