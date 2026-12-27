"use client";

import type { ModuleLoader } from "@modulerjs/storefront";

/**
 * Loads the browser part of a module, such as the button of a payment or a measuring tool: the file
 * `src/browser` of its folder in `modules/`. Every folder is in the build, and a page only loads
 * those that the admin turned on.
 */
export const loadModule: ModuleLoader = (folder) =>
  import(`../../../../modules/${folder}/src/browser`) as Promise<{ default: unknown }>;
