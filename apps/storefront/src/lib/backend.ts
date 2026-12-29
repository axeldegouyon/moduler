import { join } from "node:path";

/** Where the backend is reached from the server of the storefront. */
export const BACKEND_URL = process.env.CORE_URL ?? "http://localhost:9000";

/** In a container the app starts from the root of the repo; in development, from its folder. */
export const ROOT = process.env.STORE_ROOT ?? join(process.cwd(), "../..");
