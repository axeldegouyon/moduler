import { existsSync } from "node:fs";
import { join } from "node:path";

/** The root of the repo. */
export const root = join(import.meta.dirname, "../..");

// The one `.env` of the repo is shared by both apps; it does not exist in a container. This file
// is imported before the store config, which reads the `STORE_…` variables as soon as it loads.
if (existsSync(join(root, ".env"))) process.loadEnvFile(join(root, ".env"));
