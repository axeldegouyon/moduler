import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { z } from "zod";
import { parseInput, tokenText } from "../../../../../lib/http";
import { getRuntime } from "../../../../../runtime";

const schema = z.strictObject({ token: tokenText });

/** Carry out a privacy request confirmed from its email. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { token } = parseInput(schema, req.body);
  const result = await (await getRuntime(req.scope)).privacy.confirm(token);
  if (!result) throw new MedusaError(MedusaError.Types.NOT_FOUND, "This link is not valid");
  res.json(result);
}
