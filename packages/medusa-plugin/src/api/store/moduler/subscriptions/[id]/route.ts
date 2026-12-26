import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "zod";
import { actorId, idText, localeOf, parseInput } from "../../../../../lib/http";
import { getRuntime } from "../../../../../runtime";

const schema = z.strictObject({
  interval_days: z.number().int().positive().optional(),
  quantity: z.number().int().min(1).max(100).optional(),
  address_id: idText.optional(),
  card_id: idText.optional(),
});

/** Change the interval, quantity, address or card of a subscription. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const body = parseInput(schema, req.body);
  const { subscriptions } = await getRuntime(req.scope);
  const subscription = await subscriptions.own(req.params.id, actorId(req));
  await subscriptions.update(subscription, {
    intervalDays: body.interval_days,
    quantity: body.quantity,
    addressId: body.address_id,
    cardId: body.card_id,
  });
  const updated = await subscriptions.own(req.params.id, actorId(req));
  res.json({ subscription: await subscriptions.describe(updated, localeOf(req)) });
}
