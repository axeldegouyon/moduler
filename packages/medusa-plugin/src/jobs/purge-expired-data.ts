import type { MedusaContainer } from "@medusajs/framework/types";
import { getRuntime } from "../runtime";

/** Delete the data whose retention has ended, every night. */
export default async function run(container: MedusaContainer): Promise<void> {
  await (await getRuntime(container)).retention.purgeExpired();
}

export const config = { name: "moduler-purge-expired-data", schedule: "30 2 * * *" };
