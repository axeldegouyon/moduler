import type { MedusaContainer } from "@medusajs/framework/types";
import { getRuntime } from "../runtime";

/** Read the progress of open orders at the supplier, every two hours. */
export default async function run(container: MedusaContainer): Promise<void> {
  await (await getRuntime(container)).status.pollOpenOrders();
}

export const config = { name: "moduler-sync-order-status", schedule: "0 */2 * * *" };
