import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "zod";
import { parseInput, sendCsv } from "../../../../lib/http";
import { getRuntime } from "../../../../runtime";

const schema = z.object({ format: z.enum(["json", "csv"]).default("json") });

/** Give the margin of every product, as JSON or CSV. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { format } = parseInput(schema, req.query);
  const { economics, config } = await getRuntime(req.scope);
  const variants = await economics.listVariants();
  if (format === "json") {
    res.json({ variants, settings: config.economics });
    return;
  }
  sendCsv(
    res,
    "unit-economics.csv",
    variants.map(({ componentIds: _parts, ...row }) => row),
  );
}
