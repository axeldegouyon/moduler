import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { getRuntime } from "../../../../../../runtime";

/** Cancel a subscription at the customer's request. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { customerOrders, subscriptions } = getRuntime(req.scope);
  await subscriptions.cancel(await customerOrders.retrieveSubscription(req.params.id));
  res.sendStatus(204);
}
