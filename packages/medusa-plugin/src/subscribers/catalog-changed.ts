import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
import { getRuntime } from "../runtime";

/** Rebuild the storefront's catalog pages after a change in the admin or an import. */
export default async function onCatalogChanged({ container }: SubscriberArgs<{ id: string }>) {
  await getRuntime(container).storefrontCache.expireCatalog();
}

export const config: SubscriberConfig = {
  event: ["product", "product-variant", "product-category", "translation"].flatMap((entity) =>
    ["created", "updated", "deleted"].map((change) => `${entity}.${change}`),
  ),
};
