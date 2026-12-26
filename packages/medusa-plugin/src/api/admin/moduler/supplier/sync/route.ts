import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "zod";
import { idText, parseInput } from "../../../../../lib/http";
import { getRuntime } from "../../../../../runtime";

const schema = z.strictObject({
  what: z.enum(["rates", "catalog"]),
  supplier_id: idText.optional(),
});

/** Copy the supplier's shipping rates or catalog now. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { what, supplier_id } = parseInput(schema, req.body);
  const { supplierSync, catalogSync } = await getRuntime(req.scope);
  if (what === "rates") {
    const { methods, rates } = await supplierSync.syncRates(supplier_id);
    res.json({ methods, rates });
  } else res.json({ products: await catalogSync.run(supplier_id) });
}
