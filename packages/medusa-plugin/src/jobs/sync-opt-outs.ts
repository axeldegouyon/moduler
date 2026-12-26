import type { MedusaContainer } from "@medusajs/framework/types";
import { getRuntime } from "../runtime";

/** Copy the unsubscribes of the marketing tool, every hour. */
export default async function run(container: MedusaContainer): Promise<void> {
  await (await getRuntime(container)).profiles.syncOptOuts();
}

export const config = { name: "moduler-sync-opt-outs", schedule: "15 * * * *" };
