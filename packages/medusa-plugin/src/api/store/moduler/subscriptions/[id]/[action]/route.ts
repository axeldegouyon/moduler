import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { actorId, localeOf } from "../../../../../../lib/http";
import { getRuntime } from "../../../../../../runtime";

const ACTIONS = ["skip", "pause", "resume", "cancel"] as const;

/** Skip a charge, pause, resume or cancel a subscription. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const action = ACTIONS.find((name) => name === req.params.action);
  if (!action) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Unknown action");
  const { subscriptions } = await getRuntime(req.scope);
  const subscription = await subscriptions.own(req.params.id, actorId(req));
  await subscriptions[action](subscription);
  const updated = await subscriptions.own(req.params.id, actorId(req));
  res.json({ subscription: await subscriptions.describe(updated, localeOf(req)) });
}
