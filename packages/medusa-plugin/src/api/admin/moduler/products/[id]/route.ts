import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { countryCodeSchema, localeSchema } from "@modulerjs/config";
import { z } from "zod";
import { actorId, longText, parseInput, shortText } from "../../../../../lib/http";
import { getRuntime } from "../../../../../runtime";

const schema = z.strictObject({
  manufacturer_name: shortText,
  manufacturer_address: longText,
  manufacturer_country: countryCodeSchema,
  responsible_person_name: shortText.nullish(),
  responsible_person_address: longText.nullish(),
  product_identifier: shortText,
  warnings: z.record(localeSchema, longText),
});

/** Read the safety information and the claims of a product. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { productInfo, config } = await getRuntime(req.scope);
  const product_id = req.params.id;
  const [[safety], claims] = await Promise.all([
    productInfo.listProductSafetyInfos({ product_id }),
    productInfo.listApprovedClaims({ product_id }, { order: { created_at: "ASC" } }),
  ]);
  res.json({ safety: safety ?? null, claims, locales: config.locales });
}

/** Save the safety information of a product. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { productInfo, config } = await getRuntime(req.scope);
  await productInfo.saveSafetyInfo(
    req.params.id,
    parseInput(schema, req.body) as never,
    actorId(req),
    config.locales,
  );
  res.sendStatus(204);
}
