import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "zod";
import { actorId, idText, parseInput } from "../../../../../lib/http";
import { getRuntime } from "../../../../../runtime";

const schema = z.strictObject({ status: z.enum(["WON", "LOST"]) });

/** Record the result of a dispute whose provider sent none. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { status } = parseInput(schema, req.body);
  const { disputes } = await getRuntime(req.scope);
  await disputes.close(parseInput(idText, req.params.id), status, actorId(req));
  res.sendStatus(204);
}
