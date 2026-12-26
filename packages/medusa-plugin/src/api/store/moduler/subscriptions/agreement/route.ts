import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "zod";
import { actorId, idText, longText, parseInput } from "../../../../../lib/http";
import { getRuntime } from "../../../../../runtime";

const schema = z.strictObject({ cart_id: idText, mandate_text: longText });

/** Record the customer's agreement to future automatic charges. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { cart_id, mandate_text } = parseInput(schema, req.body);
  await (await getRuntime(req.scope)).subscriptions.agree(actorId(req), cart_id, mandate_text);
  res.sendStatus(204);
}
