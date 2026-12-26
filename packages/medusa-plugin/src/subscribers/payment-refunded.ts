import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
import { getRuntime } from "../runtime";

/** Publish a refund and take back the commission on it. */
export default async function handle({ event, container }: SubscriberArgs<{ id: string }>) {
  const { orders, changes } = await getRuntime(container);
  const orderId = await orders.findIdByPayment(event.data.id);
  if (orderId) await changes.onRefunded(orderId);
}

export const config: SubscriberConfig = { event: "payment.refunded" };
