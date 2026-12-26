import type { MedusaContainer } from "@medusajs/framework/types";
import { runEach } from "../lib/run-each";
import { getRuntime } from "../runtime";

/** Send again the approved payouts that failed, and read the state of the others. */
export default async function run(container: MedusaContainer): Promise<void> {
  const { payouts } = await getRuntime(container);
  await runEach([() => payouts.sendApproved(), () => payouts.pollSent()]);
}

export const config = { name: "moduler-follow-affiliate-payouts", schedule: "25 * * * *" };
