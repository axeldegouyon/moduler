import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "zod";
import { actorId, idText, parseInput, shortText } from "../../../../../lib/http";
import { getRuntime } from "../../../../../runtime";

const schema = z.strictObject({
  entry_ids: z.array(idText).min(1).max(1000),
  reference: shortText,
});

/** Record commissions paid outside the store. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { entry_ids, reference } = parseInput(schema, req.body);
  const payout = await getRuntime(req.scope).affiliates.recordManualPayout(
    entry_ids,
    reference,
    actorId(req),
  );
  res.json({ payout });
}
