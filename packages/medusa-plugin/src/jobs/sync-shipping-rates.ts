import type { MedusaContainer } from "@medusajs/framework/types";
import { getRuntime } from "../runtime";

/** Copy the supplier's shipping rates, every night. */
export default async function run(container: MedusaContainer): Promise<void> {
  await (await getRuntime(container)).supplierSync.syncRates();
}

export const config = { name: "moduler-sync-shipping-rates", schedule: "0 3 * * *" };
