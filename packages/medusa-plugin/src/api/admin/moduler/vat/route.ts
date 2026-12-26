import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "zod";
import { parseInput, sendCsv } from "../../../../lib/http";
import { cents } from "../../../../lib/money";
import { getRuntime } from "../../../../runtime";

const schema = z
  .object({
    from: z.iso.date(),
    to: z.iso.date(),
    format: z.enum(["json", "csv"]).default("json"),
  })
  .refine(({ from, to }) => from <= to);

/** Give the VAT of a period per country, rate and currency, as JSON or CSV. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { from, to, format } = parseInput(schema, req.query);
  const { invoices, invoiceStore } = await getRuntime(req.scope);
  // An invoice that the last hour missed must not be missing from a declaration.
  await invoices.catchUp();
  const totals = (await invoiceStore.vatTotals(from, to)).map((row) => ({
    ...row,
    net: cents(row.invoiced_net - row.credited_net),
    vat: cents(row.invoiced_vat - row.credited_vat),
  }));
  if (format === "json") res.json({ totals });
  else sendCsv(res, `vat-${from}-${to}.csv`, totals);
}
