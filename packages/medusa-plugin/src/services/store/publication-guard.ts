import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";
import { PRODUCT_INFO_MODULE } from "../../modules/product-info";
import type ProductInfoModuleService from "../../modules/product-info/service";

type Variant = { sku?: string | null; title?: string; weight?: number | null } | null;

/**
 * Refuse to publish a product without its safety information or the weights shipping needs.
 *
 * @param container Medusa's container.
 * @param productIds Products just created or changed; drafts are ignored.
 * @param locales The store's locales, each needing its warnings.
 * @throws {MedusaError} If something is missing; the message lists it.
 */
export async function assertPublishable(
  container: MedusaContainer,
  productIds: string[],
  locales: readonly string[],
): Promise<void> {
  if (productIds.length === 0) return;
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "product",
    fields: ["id", "title", "variants.sku", "variants.title", "variants.weight"],
    filters: { id: productIds, status: "published" },
  });
  const info = container.resolve<ProductInfoModuleService>(PRODUCT_INFO_MODULE);
  for (const product of data) {
    const light = (product.variants ?? []).filter((variant: Variant) => !variant?.weight);
    if (light.length > 0) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `${product.title} cannot be published. Variants without a weight: ${light
          .map((variant: Variant) => variant?.sku ?? variant?.title)
          .join(", ")}`,
      );
    }
    await info.assertPublishable(product.id, locales);
  }
}
