import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { localeSchema } from "@modulerjs/config";
import { z } from "zod";
import { emailText, parseInput } from "../../../../lib/http";
import { getRuntime } from "../../../../runtime";

const schema = z.strictObject({
  email: emailText,
  kind: z.enum(["EXPORT", "ERASE"]),
  locale: localeSchema,
});

/** Ask for an export or an erasure; the person confirms it from an email. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { email, kind, locale } = parseInput(schema, req.body);
  await (await getRuntime(req.scope)).privacy.request(email, kind, locale);
  res.sendStatus(202);
}
