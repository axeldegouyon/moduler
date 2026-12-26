import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { z } from "zod";
import { actorId, idText, parseInput } from "../../../../lib/http";
import { getRuntime } from "../../../../runtime";

const schema = z.strictObject({
  items: z
    .array(z.strictObject({ variant_id: idText, quantity: z.number().int().min(1).max(100) }))
    .min(1)
    .max(50),
});

/** Prepare the summary shown before the order button; nothing is charged. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { items } = parseInput(schema, req.body);
  const { oneClick, config } = await getRuntime(req.scope);
  if (!config.flags.oneClickBuy) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This store has no one-click purchase");
  }
  res.json(
    await oneClick.prepare(
      actorId(req),
      items.map((item) => ({ variantId: item.variant_id, quantity: item.quantity })),
    ),
  );
}
