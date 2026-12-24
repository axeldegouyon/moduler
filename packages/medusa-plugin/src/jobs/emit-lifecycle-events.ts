import type { MedusaContainer } from "@medusajs/framework/types";
import { getRuntime } from "../runtime";

/** Emit the browse, review, repurchase and inactivity events, every hour. */
export default async function run(container: MedusaContainer): Promise<void> {
  const { scheduler } = getRuntime(container);
  await scheduler.abandonedBrowsing();
  await scheduler.afterDelivery();
  await scheduler.inactiveCustomers();
}

export const config = { name: "moduler-emit-lifecycle-events", schedule: "40 * * * *" };
