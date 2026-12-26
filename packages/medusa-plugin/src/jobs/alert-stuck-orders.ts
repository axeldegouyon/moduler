import type { MedusaContainer } from "@medusajs/framework/types";
import { getRuntime } from "../runtime";

/** Alert on the orders that wait too long for the supplier, every hour. */
export default async function run(container: MedusaContainer): Promise<void> {
  await (await getRuntime(container)).routing.alertStuck();
}

export const config = { name: "moduler-alert-stuck-orders", schedule: "0 * * * *" };
