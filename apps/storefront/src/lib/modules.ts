"use client";

import type { ModuleLoader } from "@modulerjs/storefront";

/**
 * Loads the browser part of a module, such as the button of a payment or a measuring tool: the file
 * `src/browser` of its folder in `local/modules/`. Every folder is in the build, and a page only loads
 * those that the admin turned on. A store may have no module, or none with a browser part: the
 * import is optional, or it could not be built.
 */
export const loadModule: ModuleLoader = (folder) =>
  import(
    /* turbopackOptional: true */ `../../../../local/modules/${folder}/src/browser`
  ) as Promise<{
    default: unknown;
  }>;
