import type { MedusaContainer } from "@medusajs/framework/types";
import { getRuntime } from "../runtime";

/** Send again the approved payouts that failed, and read the state of the others. */
export default async function run(container: MedusaContainer): Promise<void> {
  const { payouts } = getRuntime(container);
  await payouts.sendApproved();
  await payouts.pollSent();
}

export const config = { name: "moduler-follow-affiliate-payouts", schedule: "25 * * * *" };
