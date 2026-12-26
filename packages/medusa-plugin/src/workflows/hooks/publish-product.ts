import {
  createProductsWorkflow,
  createProductVariantsWorkflow,
  updateProductsWorkflow,
  updateProductVariantsWorkflow,
} from "@medusajs/medusa/core-flows";
import type { MedusaContainer } from "@medusajs/framework/types";
import { getRuntime } from "../../runtime";
import { assertPublishable } from "../../services/store/publication-guard";

/**
 * Check products after a change; an error undoes the change.
 *
 * @param container Medusa's container.
 * @param ids The products.
 */
async function check(container: MedusaContainer, ids: (string | null | undefined)[]) {
  const productIds = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  await assertPublishable(container, productIds, (await getRuntime(container)).config.locales);
}

createProductsWorkflow.hooks.productsCreated(async ({ products }, { container }) => {
  await check(
    container,
    products.map((product) => product.id),
  );
});

updateProductsWorkflow.hooks.productsUpdated(async ({ products }, { container }) => {
  await check(
    container,
    products.map((product) => product.id),
  );
});

createProductVariantsWorkflow.hooks.productVariantsCreated(
  async ({ product_variants }, { container }) => {
    await check(
      container,
      product_variants.map((variant) => variant.product_id),
    );
  },
);

updateProductVariantsWorkflow.hooks.productVariantsUpdated(
  async ({ product_variants }, { container }) => {
    await check(
      container,
      product_variants.map((variant) => variant.product_id),
    );
  },
);
