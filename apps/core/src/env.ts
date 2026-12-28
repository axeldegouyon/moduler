import { loadEnv } from "@medusajs/framework/utils";

// The one `.env` of the repo is shared by both apps. The app runs from its folder in
// development, and from the build inside it afterwards. This file is imported first,
// because the others read the environment as soon as they load.
export const root = process.cwd().replace(/[\\/]apps[\\/]core([\\/]\.medusa[\\/]server)?$/, "");
loadEnv(process.env.NODE_ENV ?? "development", root);
