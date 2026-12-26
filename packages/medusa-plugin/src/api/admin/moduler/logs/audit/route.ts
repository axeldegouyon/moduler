import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { parseInput } from "../../../../../lib/http";
import { getRuntime } from "../../../../../runtime";
import { searchSchema } from "../schema";

const schema = searchSchema(["DONE", "REFUSED", "FAILED"]);

/** Search what operators changed. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { logs } = await getRuntime(req.scope);
  const { rows, count } = await logs.findChanges(parseInput(schema, req.query));
  res.json({ changes: rows, count });
}
