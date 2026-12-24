import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
import { getRuntime } from "../runtime";

/** Open the subscriptions bought with a new order, and warn an operator when one cannot be. */
export default async function handle({ event, container }: SubscriberArgs<{ id: string }>) {
  const { subscriptions, alerts, config } = getRuntime(container);
  if (!config.flags.subscriptions) return;
  try {
    await subscriptions.startFromOrder(event.data.id);
  } catch (error) {
    await alerts.raise({
      title: "A subscription could not be opened",
      description: (error as Error).message,
    });
    throw error;
  }
}

export const config: SubscriberConfig = { event: "order.placed" };
