import type { MedusaContainer } from "@medusajs/framework/types";
import { getRuntime } from "../runtime";

/** Approve the commissions whose return window has passed, every night. */
export default async function run(container: MedusaContainer): Promise<void> {
  await (await getRuntime(container)).affiliates.approveDueCommissions();
}

export const config = { name: "moduler-approve-commissions", schedule: "0 4 * * *" };
