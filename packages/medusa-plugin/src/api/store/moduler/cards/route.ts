import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { actorId } from "../../../../lib/http";
import { getRuntime } from "../../../../runtime";

/** List the saved cards of the signed-in customer. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  res.json({ cards: await (await getRuntime(req.scope)).cards.list(actorId(req)) });
}
