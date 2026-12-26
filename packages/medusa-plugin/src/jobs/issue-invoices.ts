import type { MedusaContainer } from "@medusajs/framework/types";
import { getRuntime } from "../runtime";

/** Issue the invoices and credit notes that the emails of the orders did not. */
export default async function run(container: MedusaContainer): Promise<void> {
  await (await getRuntime(container)).invoices.catchUp();
}

export const config = { name: "moduler-issue-invoices", schedule: "20 * * * *" };
