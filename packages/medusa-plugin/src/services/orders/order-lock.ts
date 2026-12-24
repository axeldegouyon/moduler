import type { MedusaContainer } from "@medusajs/framework/types";
import { Modules } from "@medusajs/framework/utils";

/** Seconds to wait for another change to the same order. */
const TIMEOUT_S = 30;

/**
 * The lock shared by everything that captures, routes or cancels an order: a placed order and
 * its captured payment trigger routing at the same time, and an order must not be sent while it
 * is being cancelled.
 */
export class OrderLock {
  /** @param container Medusa's container. */
  constructor(private readonly container: MedusaContainer) {}

  /**
   * Run a change alone.
   *
   * @param orderId The order.
   * @param change The change.
   * @returns What the change returns.
   * @throws If the change fails, or another one takes too long.
   */
  run<T>(orderId: string, change: () => Promise<T>): Promise<T> {
    return this.container
      .resolve(Modules.LOCKING)
      .execute(`moduler:order:${orderId}`, change, { timeout: TIMEOUT_S });
  }
}
