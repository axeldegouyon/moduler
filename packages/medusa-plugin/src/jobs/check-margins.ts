import type { MedusaContainer } from "@medusajs/framework/types";
import { getRuntime } from "../runtime";

/** Alert about weak margins, every night after the shipping rates are copied. */
export default async function run(container: MedusaContainer): Promise<void> {
  await (await getRuntime(container)).catalogSync.checkMargins();
}

export const config = { name: "moduler-check-margins", schedule: "30 3 * * *" };
