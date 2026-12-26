import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { parseInput } from "../../../../../lib/http";
import { getRuntime } from "../../../../../runtime";
import { supplierSchema } from "../schema";

/** Change the name, the country or the account of a supplier. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const input = parseInput(supplierSchema, req.body);
  const { supplierDesk } = await getRuntime(req.scope);
  res.json({ supplier: await supplierDesk.update(req.params.id, input) });
}
