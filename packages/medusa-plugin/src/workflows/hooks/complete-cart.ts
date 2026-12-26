import { completeCartWorkflow } from "@medusajs/medusa/core-flows";
import type { MedusaContainer } from "@medusajs/framework/types";
import { StepResponse } from "@medusajs/framework/workflows-sdk";
import { getRuntime } from "../../runtime";
import { orderPlacedEventId } from "../../services/events/event-ids";

interface CreatedOrder {
  order_id: string;
  cart_id: string;
}
type StepContext = { container: MedusaContainer };

// Medusa declares this hook without exporting its type. It is the only one that runs with
// the order created and the payment authorized, while an error can still undo both.
const { orderCreated } = completeCartWorkflow.hooks as unknown as {
  orderCreated: (
    invoke: (
      input: CreatedOrder,
      context: StepContext,
    ) => Promise<StepResponse<undefined, CreatedOrder>>,
    compensate: (input: CreatedOrder | undefined, context: StepContext) => Promise<void>,
  ) => void;
};

orderCreated(
  async ({ order_id, cart_id }, { container }) => {
    await (await getRuntime(container)).lifecycle.onCreated(order_id, cart_id);
    return new StepResponse(undefined, { order_id, cart_id });
  },
  async (created, { container }) => {
    if (!created) return;
    const { eventStore, affiliates, supply } = await getRuntime(container);
    await eventStore.deleteEventOutboxes(orderPlacedEventId(created.cart_id));
    await affiliates.deleteCommissionEntries({ order_id: created.order_id });
    await affiliates.deleteOrderAttributions(created.order_id);
    await supply.deleteUnroutedOrders([created.order_id]);
  },
);
