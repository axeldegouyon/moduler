import type { MedusaContainer } from "@medusajs/framework/types";
import { getRuntime } from "../runtime";

/**
 * Announce and charge subscription renewals, every half hour. Once the store turned subscriptions
 * off, each one still gets the last delivery it was told about. Without Stripe, nothing can be
 * charged: a key that was forgotten in a deployment must not end every subscription.
 */
export default async function run(container: MedusaContainer): Promise<void> {
  const { renewals, config } = await getRuntime(container);
  if (config.payments.stripe) await renewals.run();
}

export const config = { name: "moduler-renew-subscriptions", schedule: "*/30 * * * *" };
