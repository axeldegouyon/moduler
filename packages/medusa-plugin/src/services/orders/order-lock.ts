/** Seconds to wait for another change to the same order. */
export const ORDER_LOCK_TIMEOUT_S = 30;

/**
 * Name the lock shared by everything that captures, routes or cancels an order.
 *
 * @param orderId The order.
 * @returns The lock's key.
 */
export function orderLockKey(orderId: string): string {
  return `moduler:order:${orderId}`;
}
