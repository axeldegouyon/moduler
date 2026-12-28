import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Where the backend is reached from the server of the storefront. */
export const BACKEND_URL = process.env.MEDUSA_URL ?? "http://localhost:9000";

/** In a container the app starts from the root of the repo; in development, from its folder. */
export const ROOT = process.env.STORE_ROOT ?? join(process.cwd(), "../..");

/** @returns The storefront's public key, which the backend writes to a file. */
export function publishableKey(): string {
  if (process.env.MEDUSA_PUBLISHABLE_KEY) return process.env.MEDUSA_PUBLISHABLE_KEY;
  const file = process.env.PUBLISHABLE_KEY_FILE ?? join(ROOT, "local/state/publishable-key");
  return readFileSync(/* turbopackIgnore: true */ file, "utf8").trim();
}
