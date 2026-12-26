import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { localeSchema } from "@modulerjs/config";
import { z } from "zod";
import { emailText, parseInput } from "../../../../../lib/http";
import { getRuntime } from "../../../../../runtime";

const schema = z.strictObject({ email: emailText, locale: localeSchema });

/** Email a sign-in link; the answer never tells whether the email is known. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { email, locale } = parseInput(schema, req.body);
  await (await getRuntime(req.scope)).signIn.request("affiliate", email, locale);
  res.sendStatus(202);
}
