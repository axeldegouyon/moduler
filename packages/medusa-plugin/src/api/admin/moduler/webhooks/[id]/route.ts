import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { EVENT_NAMES } from "@moduler/config";
import { z } from "zod";
import { actorId, parseInput } from "../../../../../lib/http";
import { getRuntime } from "../../../../../runtime";

const schema = z.strictObject({
  url: z.string().max(2000).optional(),
  event_types: z.array(z.enum(EVENT_NAMES)).min(1).optional(),
  purpose: z.enum(["OPERATIONS", "MARKETING"]).optional(),
  is_active: z.boolean().optional(),
});

/** Change an endpoint, or turn it on or off. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { url, event_types, purpose, is_active } = parseInput(schema, req.body);
  await getRuntime(req.scope).webhookEndpoints.update(
    req.params.id,
    { url, eventTypes: event_types, purpose, isActive: is_active },
    actorId(req),
  );
  res.sendStatus(204);
}

/** Delete an endpoint and its delivery log. */
export async function DELETE(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { eventStore } = getRuntime(req.scope);
  const deliveries = await eventStore.listEventDeliveries({ endpoint_id: req.params.id });
  await eventStore.deleteEventDeliveries(deliveries.map((delivery) => delivery.id));
  await eventStore.deleteWebhookEndpoints(req.params.id);
  res.sendStatus(204);
}
