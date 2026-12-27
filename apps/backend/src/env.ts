import { loadEnv } from "@medusajs/framework/utils";

// The one `.env` of the repo is shared by both apps. The app runs from its folder in
// development, and from the build inside it afterwards. This file is imported before the store
// config, which reads the `STORE_…` variables as soon as it loads.
export const root = process.cwd().replace(/[\\/]apps[\\/]backend.*$/, "");
loadEnv(process.env.NODE_ENV ?? "development", root);
