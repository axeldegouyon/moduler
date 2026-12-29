import { existsSync } from "node:fs";
import { join } from "node:path";

/** The root of the repo. */
export const root = join(import.meta.dirname, "../../..");

// Both apps read the variables of the store in this file, which does not exist in a container. The
// module is imported first, because the others read the environment as soon as they load.
const file = join(root, "local/.env");
if (existsSync(file)) process.loadEnvFile(file);
