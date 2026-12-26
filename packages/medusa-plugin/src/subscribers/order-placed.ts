import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
import { getRuntime } from "../runtime";

/** Capture the payment of a new order and send the order to the supplier. */
export default async function onOrderPlaced({ event, container }: SubscriberArgs<{ id: string }>) {
  await (await getRuntime(container)).lifecycle.captureAndRoute(event.data.id);
}

export const config: SubscriberConfig = { event: "order.placed" };
