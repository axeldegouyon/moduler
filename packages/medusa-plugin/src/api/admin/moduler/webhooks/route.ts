import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { EVENT_NAMES } from "@modulerjs/config";
import { z } from "zod";
import { actorId, parseInput } from "../../../../lib/http";
import { getRuntime } from "../../../../runtime";

const schema = z.strictObject({
  url: z.string().max(2000),
  event_types: z.array(z.enum(EVENT_NAMES)).min(1),
  purpose: z.enum(["OPERATIONS", "MARKETING"]),
});

/** List the outgoing webhook endpoints, without their secrets. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const endpoints = await (
    await getRuntime(req.scope)
  ).eventStore.listWebhookEndpoints({}, { order: { created_at: "ASC" } });
  res.json({
    endpoints: endpoints.map(({ secret_encrypted: _secret, ...endpoint }) => endpoint),
    event_names: EVENT_NAMES,
  });
}

/** Add an endpoint; its secret is shown only in this answer. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { url, event_types, purpose } = parseInput(schema, req.body);
  const created = await (
    await getRuntime(req.scope)
  ).webhookEndpoints.create({ url, eventTypes: event_types, purpose }, actorId(req));
  res.status(201).json(created);
}
