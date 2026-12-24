import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "zod";
import { parseInput } from "../../../../../lib/http";
import { getRuntime } from "../../../../../runtime";

const schema = z.strictObject({ what: z.enum(["rates", "catalog"]) });

/** Copy the supplier's shipping rates or catalog now. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { what } = parseInput(schema, req.body);
  const { supplierSync, catalogSync } = getRuntime(req.scope);
  if (what === "rates") {
    const { methods, rates } = await supplierSync.syncRates();
    res.json({ methods, rates });
  } else res.json({ products: await catalogSync.run() });
}
