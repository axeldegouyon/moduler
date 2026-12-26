import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { idText, parseInput } from "../../../../../../lib/http";
import { getRuntime } from "../../../../../../runtime";

/** Send an invitation again. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  await (await getRuntime(req.scope)).accounts.resend(parseInput(idText, req.params.id));
  res.sendStatus(204);
}
