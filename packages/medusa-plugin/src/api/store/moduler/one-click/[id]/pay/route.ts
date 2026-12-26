import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { describeOrder } from "../../../../../../lib/order-reference";
import { z } from "zod";
import { actorId, idText, parseInput } from "../../../../../../lib/http";
import { getRuntime } from "../../../../../../runtime";

const schema = z.strictObject({ card_id: idText });

/** Pay a prepared order; calling it again never charges twice. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { card_id } = parseInput(schema, req.body);
  const result = await (
    await getRuntime(req.scope)
  ).oneClick.pay(actorId(req), req.params.id, card_id);
  res.json(
    result.status === "PAID"
      ? { status: "PAID", order: await describeOrder(req.scope, result.orderId) }
      : { status: result.status, client_secret: result.clientSecret },
  );
}
