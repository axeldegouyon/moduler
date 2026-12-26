import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "zod";
import { parseInput, sendCsv } from "../../../../lib/http";
import { getRuntime } from "../../../../runtime";

const schema = z.object({
  status: z.enum(["PENDING", "APPROVED", "VOIDED", "PAID"]).optional(),
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .optional(),
  format: z.enum(["json", "csv"]).default("json"),
});

/** List commissions, by month and status, as JSON or CSV. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { status, month, format } = parseInput(schema, req.query);
  const rows = await (await getRuntime(req.scope)).affiliateDesk.commissions({ status, month });
  if (format === "json") res.json({ commissions: rows });
  else sendCsv(res, `commissions-${month ?? "all"}.csv`, rows);
}
