import "server-only";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createStorefront } from "@modulerjs/storefront-kit/server";
import config from "@store/settings";

/** In a container the app starts from the root of the repo; in development, from its folder. */
const root = process.env.STORE_ROOT ?? join(process.cwd(), "../..");

/** @returns The storefront's public key, which the backend writes to a file. */
function publishableKey(): string {
  if (process.env.MEDUSA_PUBLISHABLE_KEY) return process.env.MEDUSA_PUBLISHABLE_KEY;
  const file = process.env.PUBLISHABLE_KEY_FILE ?? join(root, ".store/publishable-key");
  return readFileSync(/* turbopackIgnore: true */ file, "utf8").trim();
}

/** The store's config and settings, catalog, pages and API: everything a view reads from. */
export const store = createStorefront({
  config,
  backendUrl: process.env.MEDUSA_URL ?? "http://localhost:9000",
  publishableKey,
  contentDirectory: join(root, "store/content"),
  revalidateSecret: process.env.STOREFRONT_REVALIDATE_SECRET,
});
