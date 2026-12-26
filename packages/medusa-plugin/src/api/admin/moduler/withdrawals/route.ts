import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "zod";
import { idText, parseInput } from "../../../../lib/http";
import { getRuntime } from "../../../../runtime";

const schema = z.object({ order_id: idText });

/** List the withdrawals of an order. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { order_id } = parseInput(schema, req.query);
  const withdrawals = await (
    await getRuntime(req.scope)
  ).customerOrders.listWithdrawalStatements(
    { order_id },
    { relations: ["lines"], order: { submitted_at: "DESC" } },
  );
  res.json({ withdrawals });
}
