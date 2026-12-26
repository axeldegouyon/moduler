import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { z } from "zod";
import { idText, parseInput, tokenText } from "../../../../../lib/http";
import { getRuntime } from "../../../../../runtime";

const schema = z.strictObject({ token: tokenText, number: idText });

/** Give an invoice or a credit note to the customer who has the link of its order. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { token, number } = parseInput(schema, req.body);
  const document = await (await getRuntime(req.scope)).orderStatus.readDocument(token, number);
  if (!document) throw new MedusaError(MedusaError.Types.NOT_FOUND, "No document matches");
  res.json({ document });
}
