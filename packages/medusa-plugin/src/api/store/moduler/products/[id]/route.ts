import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";
import { translationFor } from "@modulerjs/config";
import { localeOf } from "../../../../../lib/http";
import { getRuntime } from "../../../../../runtime";
import { readOffers } from "../../../../../services/store/product-offers";

/** Give what Moduler adds to a product: safety, approved claims, rating and texts for search engines. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { productInfo, reviews, seoStore, config } = await getRuntime(req.scope);
  const locale = localeOf(req) ?? config.defaultLocale;
  const { id } = req.params;
  const currency = config.regions.some((region) => region.currency === req.query.currency)
    ? (req.query.currency as string)
    : config.regions[0].currency;
  const { data: variants } = await req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "variant",
    fields: ["id"],
    // A draft must not be readable by anyone who guesses or remembers its id.
    filters: { product: { id, status: "published" } } as never,
  });
  if (variants.length === 0) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Unknown product");
  const [[safety], claims, published, priorPrices, offers, seo] = await Promise.all([
    productInfo.listProductSafetyInfos({ product_id: id }),
    productInfo.listPublicClaims(id, locale),
    config.flags.reviews
      ? reviews.listPublished(id, { skip: 0, take: 1 })
      : { count: 0, average: null },
    productInfo.lowestPriorPrices(
      variants.map((variant) => variant.id),
      currency,
    ),
    readOffers(
      req.scope,
      variants.map((variant) => variant.id),
      currency,
      locale,
    ),
    seoStore.read("PRODUCT", locale, [id!]),
  ]);
  const warnings = (safety?.warnings ?? {}) as Record<string, string>;
  res.json({
    safety: safety
      ? {
          manufacturer_name: safety.manufacturer_name,
          manufacturer_address: safety.manufacturer_address,
          responsible_person_name: safety.responsible_person_name,
          responsible_person_address: safety.responsible_person_address,
          identifier: safety.product_identifier,
          warnings: translationFor(warnings, locale) ?? warnings[config.defaultLocale] ?? null,
        }
      : null,
    claims,
    // By variant on sale: the lowest price of the 30 days before the sale (Omnibus).
    lowest_prior_prices: priorPrices,
    offers,
    seo: seo[id!] ?? null,
    rating: { count: published.count, average: published.average },
  });
}
