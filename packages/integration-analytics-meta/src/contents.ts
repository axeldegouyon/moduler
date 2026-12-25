import type { META_EVENTS } from "./index.js";

/**
 * Describe the products of an event the way Meta's reference lists them. The browser and the
 * server send the same description.
 *
 * @param event The event.
 * @param contents Its products.
 * @returns The properties about the products.
 */
export function contentsOf(
  event: keyof typeof META_EVENTS,
  contents: readonly { id: string; quantity: number }[],
) {
  const isOrder = event === "checkout.started" || event === "order.placed";
  return {
    content_ids: contents.map(({ id }) => id),
    contents,
    ...(event !== "checkout.started" && { content_type: "product" }),
    ...(isOrder && { num_items: contents.reduce((sum, { quantity }) => sum + quantity, 0) }),
  };
}
