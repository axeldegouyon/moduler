import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "zod";
import { parseInput } from "../../../../lib/http";
import { getRuntime } from "../../../../runtime";

const schema = z.object({
  status: z.enum(["ACTIVE", "PAUSED", "CANCELLED"]).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

/** List the subscriptions and their renewals. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { status, limit, offset } = parseInput(schema, req.query);
  const { customerOrders, subscriptions } = getRuntime(req.scope);
  const [rows, count] = await customerOrders.listAndCountSubscriptions(status ? { status } : {}, {
    relations: ["renewals"],
    order: { created_at: "DESC" },
    take: limit,
    skip: offset,
  });
  res.json({
    count,
    subscriptions: await Promise.all(
      rows.map(async (row) => ({
        ...(await subscriptions.describe(row)),
        customer_id: row.customer_id,
        renewals: row.renewals,
      })),
    ),
  });
}
