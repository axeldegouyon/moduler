import type { MedusaContainer } from "@medusajs/framework/types";
import { getRuntime } from "../runtime";

/** Stop campaigns to contacts who no longer open them, every Monday. */
export default async function run(container: MedusaContainer): Promise<void> {
  await (await getRuntime(container)).scheduler.suppressUnengaged();
}

export const config = { name: "moduler-suppress-unengaged", schedule: "0 5 * * 1" };
