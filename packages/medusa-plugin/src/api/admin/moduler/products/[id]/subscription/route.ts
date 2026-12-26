import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { Modules } from "@medusajs/framework/utils";
import { subscriptionIntervalsOf, subscriptionIntervalsSchema } from "@modulerjs/config";
import { z } from "zod";
import { parseInput } from "../../../../../../lib/http";
import { getRuntime } from "../../../../../../runtime";

const schema = z.strictObject({ intervals_days: subscriptionIntervalsSchema });

/** Read how often a product can be delivered by subscription. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { config } = await getRuntime(req.scope);
  const { metadata } = await req.scope.resolve(Modules.PRODUCT).retrieveProduct(req.params.id);
  res.json({
    intervals_days: subscriptionIntervalsOf(metadata),
    notice_days: config.subscriptions.noticeDays,
    is_enabled: config.flags.subscriptions,
  });
}

/** Choose the intervals of a product; an empty list stops its subscriptions. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { intervals_days } = parseInput(schema, req.body);
  await (await getRuntime(req.scope)).subscriptions.offer(req.params.id, intervals_days);
  res.sendStatus(204);
}
