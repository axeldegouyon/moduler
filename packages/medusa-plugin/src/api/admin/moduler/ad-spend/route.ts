import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { currencyCodeSchema } from "@modulerjs/config";
import { AD_CHANNELS } from "../../../../modules/reporting/models";
import { z } from "zod";
import { parseInput, readCsv } from "../../../../lib/http";
import { getRuntime } from "../../../../runtime";

const row = z.strictObject({
  day: z.iso.date(),
  channel: z.enum(AD_CHANNELS),
  amount: z.coerce.number().nonnegative(),
  currency_code: currencyCodeSchema,
});
const schema = z.union([
  z.strictObject({ rows: z.array(row).min(1).max(5000) }),
  z.strictObject({ csv: z.string().min(1).max(2_000_000) }),
]);

/** Enter ad spend by hand or from a CSV; a day entered again is replaced. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const body = parseInput(schema, req.body);
  const fromCsv = "csv" in body;
  const rows = fromCsv
    ? parseInput(z.array(row).min(1).max(5000), readCsv(body.csv, Object.keys(row.shape)))
    : body.rows;
  await (await getRuntime(req.scope)).reporting.importAdSpend(rows, fromCsv ? "csv" : "manual");
  res.json({ rows: rows.length });
}
