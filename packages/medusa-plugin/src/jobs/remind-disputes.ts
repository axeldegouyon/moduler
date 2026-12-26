import type { MedusaContainer } from "@medusajs/framework/types";
import { getRuntime } from "../runtime";

/** Remind the operators of the disputes to answer in the next days, every morning. */
export default async function run(container: MedusaContainer): Promise<void> {
  await (await getRuntime(container)).disputes.remind();
}

export const config = { name: "moduler-remind-disputes", schedule: "0 7 * * *" };
