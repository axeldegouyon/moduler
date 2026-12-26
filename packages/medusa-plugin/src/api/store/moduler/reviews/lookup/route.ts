import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { z } from "zod";
import { parseInput, tokenText } from "../../../../../lib/http";
import { getRuntime } from "../../../../../runtime";

const schema = z.strictObject({ token: tokenText });

/** List the products a review link lets its holder review. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { token } = parseInput(schema, req.body);
  const { reviewDesk, config } = await getRuntime(req.scope);
  const lines = config.flags.reviews ? await reviewDesk.open(token) : null;
  if (!lines) throw new MedusaError(MedusaError.Types.NOT_FOUND, "This review link is not valid");
  res.json({ lines });
}
