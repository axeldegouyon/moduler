import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { getRuntime } from "../../../../../runtime";

/** Group the approved commissions into payouts now. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  res.json({ payout_ids: await (await getRuntime(req.scope)).payouts.prepareRun() });
}
