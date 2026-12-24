import type { MedusaContainer } from "@medusajs/framework/types";
import { getRuntime } from "../runtime";

/** Retry failed hand-offs and recover interrupted orders, every five minutes. */
export default async function run(container: MedusaContainer): Promise<void> {
  const { lifecycle, routing, supply } = getRuntime(container);
  await routing.retryPending();
  await lifecycle.recover(async (orderIds) => {
    const routed = await supply.listSupplierOrders({ order_id: orderIds });
    return new Set(routed.map((order) => order.order_id));
  });
}

export const config = { name: "moduler-route-orders", schedule: "*/5 * * * *" };
