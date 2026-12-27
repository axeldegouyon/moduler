import { buildSitemap } from "@modulerjs/storefront-kit/server";
import { store } from "@/lib/storefront";

// Built when it is asked for: the backend does not run while the image is built.
export const dynamic = "force-dynamic";

/** Every public page, in every language it exists in. */
export default function sitemap() {
  return buildSitemap({ config: store.base, catalog: store.catalog, pages: store.pages });
}
