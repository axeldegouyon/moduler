import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { actorId, localeOf } from "../../../../lib/http";
import { getRuntime } from "../../../../runtime";

/** List the subscriptions of the signed-in customer. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { subscriptions } = await getRuntime(req.scope);
  res.json({ subscriptions: await subscriptions.list(actorId(req), localeOf(req)) });
}
