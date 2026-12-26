import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "zod";
import { actorId, longText, parseInput } from "../../../../../lib/http";
import { getRuntime } from "../../../../../runtime";

const schema = z.strictObject({ day: z.iso.date(), cause: longText });

/** Save what explains a day. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { day, cause } = parseInput(schema, req.body);
  await (await getRuntime(req.scope)).reporting.saveNote(day, cause, actorId(req));
  res.sendStatus(204);
}
