import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { localeOf } from "../../../../../lib/http";
import { getRuntime } from "../../../../../runtime";

/** Give what search engines show of the categories, by id. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { seoStore, config } = await getRuntime(req.scope);
  res.json({ seo: await seoStore.read("CATEGORY", localeOf(req) ?? config.defaultLocale) });
}
