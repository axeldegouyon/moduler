import type { MedusaContainer } from "@medusajs/framework/types";
import { getRuntime } from "../runtime";

/** Prepare the affiliate payouts on the days the store chose. */
export default async function run(container: MedusaContainer): Promise<void> {
  await (await getRuntime(container)).payouts.runOnSchedule();
}

export const config = { name: "moduler-run-affiliate-payouts", schedule: "0 6 * * *" };
