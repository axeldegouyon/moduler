import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "zod";
import { idText, parseInput } from "../../../../lib/http";
import { getRuntime } from "../../../../runtime";

const schema = z.object({
  order_id: idText.optional(),
  open: z.stringbool().default(false),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

/** List the disputes, first those whose deadline is the nearest. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { order_id, open, limit, offset } = parseInput(schema, req.query);
  const { disputes, disputeStore, orders } = await getRuntime(req.scope);
  const [rows, count] = await disputeStore.listAndCountPaymentDisputes(
    {
      ...(order_id && { order_id }),
      ...(open && { status: ["OPEN", "UNDER_REVIEW"] }),
    } as never,
    { order: open ? { due_by: "ASC" } : { opened_at: "DESC" }, take: limit, skip: offset },
  );
  const placed = await orders.list({
    id: rows.flatMap((row) => (row.order_id ? [row.order_id] : [])),
  });
  const numbers = new Map(placed.map(({ id, number }) => [id, number]));
  res.json({
    disputes: rows.map((row) => ({
      id: row.id,
      provider: row.provider,
      reference: row.provider_ref,
      order_id: row.order_id,
      order_number: row.order_id ? (numbers.get(row.order_id) ?? null) : null,
      amount: Number(row.amount),
      currency_code: row.currency_code,
      reason: row.reason,
      status: row.status,
      due_by: row.due_by,
      opened_at: row.opened_at,
      closed_at: row.closed_at,
      url: disputes.portalUrl(row),
    })),
    count,
  });
}
