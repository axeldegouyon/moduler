import "server-only";
import { join } from "node:path";
import { createStorefront } from "@modulerjs/storefront-kit/server";
import config from "@store/settings";
import { BACKEND_URL, publishableKey, ROOT } from "./backend";

/** The store's config and settings, catalog, pages and API: everything a view reads from. */
export const store = createStorefront({
  config,
  backendUrl: BACKEND_URL,
  publishableKey,
  contentDirectory: join(ROOT, "store/content"),
  revalidateSecret: process.env.STOREFRONT_REVALIDATE_SECRET,
  cloudflare: {
    zoneId: process.env.CLOUDFLARE_ZONE_ID,
    apiToken: process.env.CLOUDFLARE_API_TOKEN,
  },
});
