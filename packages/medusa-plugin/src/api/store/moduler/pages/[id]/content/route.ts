import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { idText, localeOf, parseInput } from "../../../../../../lib/http";
import { getRuntime } from "../../../../../../runtime";

/** Give the content of a published page in a language, with its pictures. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { pages, config } = await getRuntime(req.scope);
  const id = parseInput(idText, req.params.id);
  res.json(await pages.content(id, localeOf(req) ?? config.defaultLocale));
}
