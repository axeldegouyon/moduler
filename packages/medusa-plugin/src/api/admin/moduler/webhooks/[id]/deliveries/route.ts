import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "zod";
import { parseInput } from "../../../../../../lib/http";
import { getRuntime } from "../../../../../../runtime";

const schema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

/** Show the delivery log of an endpoint. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { limit, offset } = parseInput(schema, req.query);
  const [deliveries, count] = await (
    await getRuntime(req.scope)
  ).eventStore.listAndCountEventDeliveries(
    { endpoint_id: req.params.id },
    { relations: ["event"], order: { created_at: "DESC" }, take: limit, skip: offset },
  );
  res.json({
    count,
    deliveries: deliveries.map(({ event, ...delivery }) => ({
      ...delivery,
      event_name: event.name,
      occurred_at: event.occurred_at,
    })),
  });
}
