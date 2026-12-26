import type { MedusaContainer } from "@medusajs/framework/types";
import { getRuntime } from "../runtime";

/** Emit the reminders of abandoned carts, every ten minutes. */
export default async function run(container: MedusaContainer): Promise<void> {
  await (await getRuntime(container)).scheduler.abandonedCarts();
}

export const config = { name: "moduler-emit-cart-reminders", schedule: "*/10 * * * *" };
