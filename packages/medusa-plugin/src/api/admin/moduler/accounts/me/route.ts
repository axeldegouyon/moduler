import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { actorId } from "../../../../../lib/http";
import { getRuntime } from "../../../../../runtime";

/** Tell an operator their own role; null when nobody gave them one. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { accounts } = await getRuntime(req.scope);
  res.json({ role: await accounts.roleOf(actorId(req)) });
}
