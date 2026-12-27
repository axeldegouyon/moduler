import { root } from "./src/env";
import { defineConfig } from "@medusajs/framework/utils";
import { modulerMedusaConfig } from "@modulerjs/core/config/medusa";
import { loadModules } from "@modulerjs/core/services/modules/load-modules";
import { loadThemes } from "@modulerjs/core/services/themes/themes";
import { reportError } from "./src/error-tracker";

// The folders of `local/modules/` and `local/themes/`: the admin turns them on and sets their accounts.
export default defineConfig(
  modulerMedusaConfig({
    modules: loadModules(root),
    themes: loadThemes(root),
    onError: reportError,
  }),
);
