import "server-only";
import { createStorefront } from "@modulerjs/storefront/server";
import { BACKEND_URL, publishableKey, ROOT } from "./backend";

/** The store's config and settings, catalog, pages and API: everything a view reads from. */
export const store = createStorefront({
  backendUrl: BACKEND_URL,
  publishableKey,
  revalidateSecret: process.env.STOREFRONT_REVALIDATE_SECRET,
  root: ROOT,
});
