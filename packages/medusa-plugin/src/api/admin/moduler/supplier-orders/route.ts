import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "zod";
import { idText, parseInput } from "../../../../lib/http";
import { getRuntime } from "../../../../runtime";

const schema = z.object({
  order_id: idText.optional(),
  queue: z.stringbool().default(false),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

/** List supplier orders; the queue holds those an operator must place by hand. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { order_id, queue, limit, offset } = parseInput(schema, req.query);
  const { supply, orders } = await getRuntime(req.scope);
  const [rows, count] = await supply.listAndCountSupplierOrders(
    { ...(order_id && { order_id }), ...(queue && { handoff_status: "IN_MANUAL_QUEUE" }) },
    {
      relations: [
        "lines",
        "lines.supplier_product",
        "shipments",
        "stage_events",
        "shipping_method",
      ],
      order: { created_at: "DESC" },
      take: limit,
      skip: offset,
    },
  );
  const placed = await orders.list({ id: rows.map((row) => row.order_id) });
  res.json({
    count,
    supplier_orders: rows.map((row) => {
      const order = placed.find((candidate) => candidate.id === row.order_id);
      return {
        ...row,
        order_number: order?.number,
        // Addresses are shown only for orders that must be placed by hand.
        recipient: row.handoff_status === "IN_MANUAL_QUEUE" ? order?.recipient : undefined,
      };
    }),
  });
}
