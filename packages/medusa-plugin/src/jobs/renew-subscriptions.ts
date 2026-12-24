import type { MedusaContainer } from "@medusajs/framework/types";
import { getRuntime } from "../runtime";

/** Announce and charge subscription renewals, every half hour. */
export default async function run(container: MedusaContainer): Promise<void> {
  const { renewals, config } = getRuntime(container);
  if (config.flags.subscriptions) await renewals.run();
}

export const config = { name: "moduler-renew-subscriptions", schedule: "*/30 * * * *" };
