import { buildSitemap } from "@modulerjs/storefront/server";
import { store } from "@/lib/storefront";

// Built when it is asked for: the backend does not run while the image is built.
export const dynamic = "force-dynamic";

/** Every public page, in every language it exists in. */
export default async function sitemap() {
  const { catalog, pages } = store;
  return buildSitemap({ config: await store.readConfig(), catalog, pages });
}
