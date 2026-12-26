import type { MedusaContainer } from "@medusajs/framework/types";
import { getRuntime } from "../runtime";
import { orderPlacedEventId } from "../services/events/event-ids";

/**
 * Describe a new order for the page that thanks the customer.
 *
 * @param container Medusa's container.
 * @param orderId The order.
 * @param cartId Its cart, to give the event id that the browser and the server share.
 * @returns Its number, total, products and status link.
 */
export async function describeOrder(container: MedusaContainer, orderId: string, cartId?: string) {
  const { orders, links, config } = await getRuntime(container);
  const order = (await orders.read(orderId))!;
  return {
    id: order.id,
    order_number: order.number,
    total: order.total,
    currency_code: order.currencyCode,
    items: order.lines.map(({ productId, quantity }) => ({ product_id: productId, quantity })),
    event_id: cartId ? orderPlacedEventId(cartId) : null,
    status_url: links.link(
      order.locale ?? config.defaultLocale,
      "order-status",
      "order-status",
      order.id,
    ),
  };
}
