import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { FULFILMENT_STAGES } from "@modulerjs/config";
import { z } from "zod";
import { actorId, parseInput, shortText } from "../../../../../../lib/http";
import { getRuntime } from "../../../../../../runtime";

const schema = z.strictObject({
  stage: z.enum(FULFILMENT_STAGES),
  carrier: shortText.optional(),
  tracking_number: shortText.optional(),
  tracking_url: z.url({ protocol: /^https$/ }).optional(),
});

/** Enter the progress read in the supplier's portal. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const body = parseInput(schema, req.body);
  await (
    await getRuntime(req.scope)
  ).status.onOperatorUpdate(
    req.params.id,
    {
      supplierStatus: "operator",
      stage: body.stage,
      onHold: false,
      trackings:
        body.carrier && body.tracking_number
          ? [
              {
                carrier: body.carrier,
                trackingNumber: body.tracking_number,
                trackingUrl: body.tracking_url,
              },
            ]
          : [],
    },
    actorId(req),
  );
  res.sendStatus(204);
}
