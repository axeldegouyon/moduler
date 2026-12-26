import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { parseInput, shortText } from "../../../../lib/http";
import { getRuntime } from "../../../../runtime";
import { supplierSchema } from "./schema";

const schema = supplierSchema.extend({ adapter_key: shortText });

/** List the suppliers, and the connectors a new one can use. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  res.json(await (await getRuntime(req.scope)).supplierDesk.list());
}

/** Add a supplier. It gets no order until it is activated. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const input = parseInput(schema, req.body);
  res.json({ supplier: await (await getRuntime(req.scope)).supplierDesk.create(input) });
}
