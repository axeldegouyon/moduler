import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { currencyCodeSchema } from "@modulerjs/config";
import { z } from "zod";
import { idText, parseInput, readCsv, shortText } from "../../../../../lib/http";
import { getRuntime } from "../../../../../runtime";

const row = z.strictObject({
  sku: shortText,
  supplier_sku: shortText,
  unit_cost: z.coerce.number().nonnegative(),
  currency_code: currencyCodeSchema,
  stock: z.union([z.literal("").transform(() => null), z.coerce.number().int().min(0)]).nullable(),
});
const schema = z.union([
  z.strictObject({ products: z.array(row).min(1).max(1000), supplier_id: idText.optional() }),
  z.strictObject({ csv: z.string().min(1).max(2_000_000), supplier_id: idText.optional() }),
]);

/** Map variants to supplier products with their cost and stock, by hand or from a CSV. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const body = parseInput(schema, req.body);
  const rows =
    "csv" in body
      ? parseInput(z.array(row).min(1).max(1000), readCsv(body.csv, Object.keys(row.shape)))
      : body.products;
  res.json({
    products: await (await getRuntime(req.scope)).supplierProducts.save(rows, body.supplier_id),
  });
}
