import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";

export interface VariantOffer {
  /** "Buy more, save more": the unit price from each quantity. */
  tiers: { from: number; amount: number }[];
  /** What a bundle contains; empty for a simple variant. */
  components: { product_id: string; title: string; quantity: number }[];
}

interface OfferRow {
  id: string;
  prices: {
    amount: unknown;
    currency_code: string;
    min_quantity: unknown;
    price_list_id?: string | null;
  }[];
  inventory_items: { inventory_item_id: string; required_quantity: number }[];
}

interface StockRow {
  product: { id: string; title: string };
  inventory_items: { inventory_item_id: string; required_quantity: number }[];
}

/**
 * Read what Medusa's store API does not show of variants: their price tiers and bundles.
 *
 * @param container Medusa's container.
 * @param variantIds The variants of one product.
 * @param currency The currency of the tiers.
 * @param locale The language of the titles.
 * @returns The offer of each variant.
 */
export async function readOffers(
  container: MedusaContainer,
  variantIds: string[],
  currency: string,
  locale: string,
): Promise<Record<string, VariantOffer>> {
  if (variantIds.length === 0) return {};
  const query = container.resolve(ContainerRegistrationKeys.QUERY);
  const { data } = await query.graph({
    entity: "variant",
    fields: [
      "id",
      "prices.*",
      "inventory_items.inventory_item_id",
      "inventory_items.required_quantity",
    ],
    filters: { id: variantIds },
  });
  const rows = data as unknown as OfferRow[];
  const isBundle = (row: OfferRow) =>
    row.inventory_items.length > 1 || row.inventory_items[0]?.required_quantity > 1;
  const itemIds = rows.filter(isBundle).flatMap((row) => row.inventory_items.map(itemOf));
  const owners = await componentOwners(container, itemIds, locale);
  return Object.fromEntries(
    rows.map((row) => [
      row.id,
      {
        tiers: row.prices
          .filter(
            (price) =>
              price.currency_code === currency &&
              !price.price_list_id &&
              Number(price.min_quantity ?? 1) > 1,
          )
          .map((price) => ({ from: Number(price.min_quantity), amount: Number(price.amount) }))
          .sort((a, b) => a.from - b.from),
        components: isBundle(row)
          ? row.inventory_items.flatMap((item) => {
              const product = owners.get(itemOf(item));
              return product
                ? {
                    product_id: product.id,
                    title: product.title,
                    quantity: item.required_quantity,
                  }
                : [];
            })
          : [],
      },
    ]),
  );
}

/** @param item A stock item of a variant. @returns Its id. */
const itemOf = (item: { inventory_item_id: string }) => item.inventory_item_id;

/**
 * Find the products sold on their own behind the stock items of a bundle.
 *
 * @param container Medusa's container.
 * @param itemIds The stock items.
 * @param locale The language of the titles.
 * @returns The product of each item.
 */
async function componentOwners(container: MedusaContainer, itemIds: string[], locale: string) {
  if (itemIds.length === 0) return new Map<string, StockRow["product"]>();
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "product_variant_inventory_item",
    fields: ["variant_id", "inventory_item_id"],
    filters: { inventory_item_id: itemIds },
  });
  const { data: variants } = await container.resolve(ContainerRegistrationKeys.QUERY).graph(
    {
      entity: "variant",
      fields: [
        "product.id",
        "product.title",
        "inventory_items.inventory_item_id",
        "inventory_items.required_quantity",
      ],
      filters: { id: (data as { variant_id: string }[]).map((link) => link.variant_id) },
    },
    { locale },
  );
  return new Map(
    (variants as unknown as StockRow[])
      .filter(
        ({ inventory_items: items }) => items.length === 1 && items[0].required_quantity === 1,
      )
      .map((variant) => [itemOf(variant.inventory_items[0]), variant.product]),
  );
}
