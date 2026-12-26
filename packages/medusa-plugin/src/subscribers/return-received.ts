import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
import { getRuntime } from "../runtime";

/** Refund a return once its items are received. */
export default async function handle({
  event,
  container,
}: SubscriberArgs<{ order_id: string; return_id: string }>) {
  await (
    await getRuntime(container)
  ).changes.refundReceived(event.data.order_id, event.data.return_id);
}

export const config: SubscriberConfig = { event: "order.return_received" };
