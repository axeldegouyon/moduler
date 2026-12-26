import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
import { Modules } from "@medusajs/framework/utils";
import { getRuntime } from "../runtime";

/** The tag of every answer that holds a product. */
const PRODUCTS = "Product:list:*";

/** Rebuild the storefront's catalog pages after a change in the admin or an import. */
export default async function onCatalogChanged({ container }: SubscriberArgs<{ id: string }>) {
  // Medusa clears what holds the changed record itself, which misses a price list: its name is
  // not in the prices it changes. It comes first, or the pages would be rebuilt from old answers.
  const cache = container.resolve(Modules.CACHING, { allowUnregistered: true });
  await cache?.clear({ tags: [PRODUCTS] });
  // Not awaited: it waits for other changes, and events are handled one at a time, so an import
  // would hold back the emails of the orders. It reports its own failures.
  void (await getRuntime(container)).storefrontCache.expireCatalog();
}

export const config: SubscriberConfig = {
  event: [
    ...["product", "product-variant", "product-category", "price-list", "translation"].flatMap(
      (entity) => ["created", "updated", "deleted"].map((change) => `${entity}.${change}`),
    ),
    ...["added", "updated", "removed"].map((change) => `price-list.prices_${change}`),
  ],
};
