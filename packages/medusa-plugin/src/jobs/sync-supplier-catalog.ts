import type { MedusaContainer } from "@medusajs/framework/types";
import { getRuntime } from "../runtime";

/** Copy the supplier's costs and stock, every hour. */
export default async function run(container: MedusaContainer): Promise<void> {
  await (await getRuntime(container)).catalogSync.run();
}

export const config = { name: "moduler-sync-supplier-catalog", schedule: "20 * * * *" };
