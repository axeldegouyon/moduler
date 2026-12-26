import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
import { getRuntime } from "../runtime";

/** Route an order whose payment is confirmed later, by a webhook or by an operator. */
export default async function onPaymentCaptured({
  event,
  container,
}: SubscriberArgs<{ id: string }>) {
  const { orders, lifecycle } = await getRuntime(container);
  const orderId = await orders.findIdByPayment(event.data.id);
  if (orderId) await lifecycle.captureAndRoute(orderId);
}

export const config: SubscriberConfig = { event: "payment.captured" };
