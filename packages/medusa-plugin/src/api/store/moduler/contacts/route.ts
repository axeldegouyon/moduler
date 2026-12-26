import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { localeSchema, subjectIdSchema } from "@modulerjs/config";
import { z } from "zod";
import { emailText, parseInput } from "../../../../lib/http";
import { getRuntime } from "../../../../runtime";

const schema = z.strictObject({
  email: emailText,
  locale: localeSchema,
  subject_id: subjectIdSchema,
  opt_in: z.boolean(),
  source: z.string().regex(/^[a-z0-9-]{1,32}$/),
  policy_version: z.string().regex(/^[A-Za-z0-9._-]{1,32}$/),
});

/** Record an email given in a form of the storefront. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const body = parseInput(schema, req.body);
  await (
    await getRuntime(req.scope)
  ).profiles.capture({
    email: body.email,
    locale: body.locale,
    subjectId: body.subject_id,
    optIn: body.opt_in,
    source: body.source,
    policyVersion: body.policy_version,
  });
  res.sendStatus(204);
}
