import type { MedusaContainer } from "@medusajs/framework/types";
import { getRuntime } from "../runtime";

/** Record the addresses of the whole catalog, every night, in case an event was lost. */
export default async function run(container: MedusaContainer): Promise<void> {
  const { addressBook } = await getRuntime(container);
  await addressBook.record("PRODUCT");
  await addressBook.record("CATEGORY");
}

export const config = { name: "moduler-record-addresses", schedule: "40 3 * * *" };
