import {
  createOrderFulfillmentWorkflow,
  createOrderShipmentWorkflow,
  markOrderFulfillmentAsDeliveredWorkflow,
} from "@medusajs/medusa/core-flows";
import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";

interface FulfillmentRow {
  id: string;
  shipped_at: string | null;
  delivered_at: string | null;
  canceled_at: string | null;
}

/**
 * Copies the supplier's progress to Medusa's own fulfillment records, so that the admin,
 * the stock and the returns of Medusa stay correct.
 */
export class FulfillmentMirror {
  /** @param container Medusa's container. */
  constructor(private readonly container: MedusaContainer) {}

  /**
   * Mark every item of an order as shipped.
   *
   * @param orderId The order.
   * @returns The Medusa fulfillment.
   */
  async ship(orderId: string): Promise<FulfillmentRow> {
    let { fulfillment, items } = await this.read(orderId);
    if (!fulfillment) {
      await createOrderFulfillmentWorkflow(this.container).run({
        input: { order_id: orderId, items, no_notification: true },
      });
      ({ fulfillment, items } = await this.read(orderId));
    }
    if (!fulfillment) throw new Error(`Order ${orderId} has no fulfillment`);
    if (!fulfillment.shipped_at) {
      await createOrderShipmentWorkflow(this.container).run({
        input: {
          order_id: orderId,
          fulfillment_id: fulfillment.id,
          items,
          labels: [],
          no_notification: true,
        },
      });
    }
    return fulfillment;
  }

  /**
   * Mark an order as delivered, shipping it first when that update was missed.
   *
   * @param orderId The order.
   */
  async deliver(orderId: string): Promise<void> {
    const fulfillment = await this.ship(orderId);
    if (fulfillment.delivered_at) return;
    await markOrderFulfillmentAsDeliveredWorkflow(this.container).run({
      input: { orderId, fulfillmentId: fulfillment.id },
    });
  }

  /**
   * Read what Medusa knows of the shipping of an order.
   *
   * @param orderId The order.
   * @returns The active fulfillment, if any, and the items of the order.
   */
  private async read(orderId: string): Promise<{
    fulfillment: FulfillmentRow | undefined;
    items: { id: string; quantity: number }[];
  }> {
    const { data } = await this.container.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "order",
      fields: ["items.id", "items.quantity", "fulfillments.*"],
      filters: { id: orderId },
    });
    const [order] = data as unknown as {
      items: { id: string; quantity: number }[];
      fulfillments?: FulfillmentRow[];
    }[];
    return {
      fulfillment: order.fulfillments?.find((candidate) => !candidate.canceled_at),
      items: order.items.map(({ id, quantity }) => ({ id, quantity: Number(quantity) })),
    };
  }
}
