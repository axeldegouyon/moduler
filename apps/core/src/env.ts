import { join } from "node:path";
import { loadEnv } from "@medusajs/framework/utils";

// Both apps read the variables of the store in `local/.env`. The app runs from its folder in
// development, and from the build inside it afterwards. This file is imported first,
// because the others read the environment as soon as they load.
export const root = process.cwd().replace(/[\\/]apps[\\/]core([\\/]\.medusa[\\/]server)?$/, "");
loadEnv(process.env.NODE_ENV ?? "development", join(root, "local"));
