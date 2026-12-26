import type { MedusaContainer } from "@medusajs/framework/types";
import { getRuntime } from "../runtime";

/** Deliver the outbox to its sinks, every minute. */
export default async function run(container: MedusaContainer): Promise<void> {
  await (await getRuntime(container)).dispatcher.dispatchPending();
}

export const config = { name: "moduler-dispatch-events", schedule: "* * * * *" };
