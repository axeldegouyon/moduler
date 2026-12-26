import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "zod";
import { actorId, idText, parseInput } from "../../../../lib/http";
import { getRuntime } from "../../../../runtime";

const schema = z.strictObject({ payout_ids: z.array(idText).min(1).max(500) });

/** List the affiliate payouts. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { affiliates, payoutGateways } = await getRuntime(req.scope);
  const payouts = await affiliates.listAffiliatePayouts(
    {},
    { relations: ["affiliate"], order: { created_at: "DESC" }, take: 200 },
  );
  res.json({ payouts, providers: [...payoutGateways.keys()] });
}

/** Approve payouts, which sends the money. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { payout_ids } = parseInput(schema, req.body);
  res.json({
    approved: await (await getRuntime(req.scope)).payouts.approve(payout_ids, actorId(req)),
  });
}
