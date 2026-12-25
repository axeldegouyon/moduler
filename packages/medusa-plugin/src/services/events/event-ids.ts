import type { FulfilmentStage } from "@modulerjs/config";
import { stableUuid } from "../../lib/subject";

/**
 * Get the event id of a purchase. The storefront reads the same one from the order, so that
 * Meta counts the Pixel and the server event once.
 *
 * @param cartId The cart.
 * @returns The event id.
 */
export function orderPlacedEventId(cartId: string): string {
  return stableUuid(`order.placed:${cartId}`);
}

/**
 * Get the event id of a stage, which an order reaches once.
 *
 * @param orderId The order.
 * @param stage The stage.
 * @returns The event id.
 */
export function stageEventId(orderId: string, stage: FulfilmentStage): string {
  return stableUuid(`order.stage_changed:${orderId}:${stage}`);
}
