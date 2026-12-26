import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { getRuntime } from "../../../../../../runtime";

/** Cancel a subscription at the customer's request. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { subscriptionStore, subscriptions } = await getRuntime(req.scope);
  await subscriptions.cancel(await subscriptionStore.retrieveSubscription(req.params.id));
  res.sendStatus(204);
}
