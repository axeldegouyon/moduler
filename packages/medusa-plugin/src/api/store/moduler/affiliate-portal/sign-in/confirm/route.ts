import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "zod";
import { originOf, parseInput, tokenText } from "../../../../../../lib/http";
import { getRuntime } from "../../../../../../runtime";

const schema = z.strictObject({ token: tokenText });

/** Open a session from a link, once. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { token } = parseInput(schema, req.body);
  const { signIn } = await getRuntime(req.scope);
  res.json({ token: await signIn.confirm("affiliate", token, originOf(req)) });
}
