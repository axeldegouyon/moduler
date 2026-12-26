import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { getRuntime } from "../../../../runtime";

/** Give the old addresses of products, categories and pages, with the new ones. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { addressBook, pageStore } = await getRuntime(req.scope);
  res.json({ redirects: await addressBook.redirects(pageStore) });
}
