import type { MedusaContainer } from "@medusajs/framework/types";
import { runEach } from "../lib/run-each";
import { getRuntime } from "../runtime";

/** Emit the browse, review, repurchase and inactivity events, every hour. */
export default async function run(container: MedusaContainer): Promise<void> {
  const { scheduler } = await getRuntime(container);
  await runEach([
    () => scheduler.abandonedBrowsing(),
    () => scheduler.afterDelivery(),
    () => scheduler.inactiveCustomers(),
  ]);
}

export const config = { name: "moduler-emit-lifecycle-events", schedule: "40 * * * *" };
