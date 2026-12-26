import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { subjectIdSchema } from "@modulerjs/config";
import { z } from "zod";
import { parseInput } from "../../../../lib/http";
import { getRuntime } from "../../../../runtime";

const schema = z.strictObject({
  subject_id: subjectIdSchema,
  policy_version: z.string().regex(/^[A-Za-z0-9._-]{1,32}$/),
  purposes: z.strictObject({ ANALYTICS: z.boolean(), MARKETING: z.boolean() }),
});

/** Store a visitor's choice of trackers. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const body = parseInput(schema, req.body);
  await (
    await getRuntime(req.scope)
  ).eventStore.recordConsent({
    subjectId: body.subject_id,
    policyVersion: body.policy_version,
    purposes: body.purposes,
  });
  res.sendStatus(204);
}
