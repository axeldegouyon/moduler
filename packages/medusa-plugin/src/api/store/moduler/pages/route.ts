import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { getRuntime } from "../../../../runtime";

/** List the published pages in every language, without their content. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  res.json({ pages: await (await getRuntime(req.scope)).pages.published() });
}
