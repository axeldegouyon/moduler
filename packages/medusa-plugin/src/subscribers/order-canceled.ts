import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
import { getRuntime } from "../runtime";

/** Cancel at the supplier an order that an operator cancelled in the admin. */
export default async function handle({ event, container }: SubscriberArgs<{ id: string }>) {
  const { changes } = await getRuntime(container);
  await changes.cancelAtSupplier(event.data.id);
  // Medusa refunds a cancelled order without a refund event.
  await changes.onRefunded(event.data.id);
}

export const config: SubscriberConfig = { event: "order.canceled" };
