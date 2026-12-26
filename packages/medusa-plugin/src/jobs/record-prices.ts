import type { MedusaContainer } from "@medusajs/framework/types";
import { getRuntime } from "../runtime";

/** Record the current prices, every hour, for the lowest price of the last 30 days. */
export default async function run(container: MedusaContainer): Promise<void> {
  await (await getRuntime(container)).priceHistory.record();
}

export const config = { name: "moduler-record-prices", schedule: "5 * * * *" };
