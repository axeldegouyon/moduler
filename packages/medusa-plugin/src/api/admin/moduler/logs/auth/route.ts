import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { parseInput } from "../../../../../lib/http";
import { getRuntime } from "../../../../../runtime";
import { searchSchema } from "../schema";

const schema = searchSchema(["SUCCEEDED", "FAILED", "DELAYED"]);

/** Search the sign-ins and the attempts that failed. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { logs } = await getRuntime(req.scope);
  const { rows, count } = await logs.findSignIns(parseInput(schema, req.query));
  res.json({ sign_ins: rows, count });
}
