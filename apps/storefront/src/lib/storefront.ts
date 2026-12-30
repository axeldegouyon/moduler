import "server-only";
import { createStorefront } from "@moduler/storefront/server";
import { modules } from "@/generated/modules";
import { BACKEND_URL, ROOT } from "./backend";

/** The store's config and settings, catalog, pages and API: everything a view reads from. */
export const store = createStorefront({
  backendUrl: BACKEND_URL,
  revalidateSecret: process.env.STOREFRONT_REVALIDATE_SECRET,
  root: ROOT,
  modules,
});
