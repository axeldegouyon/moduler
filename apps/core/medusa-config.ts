import { root } from "./src/env";
import { defineConfig } from "@medusajs/framework/utils";
import { modulerMedusaConfig } from "@moduler/core/config/medusa";
import { loadModules } from "@moduler/core/services/modules/load-modules";
import { loadThemes } from "@moduler/core/services/themes/themes";
import { reportError } from "./src/error-tracker";

// The folders of `local/modules/` and `local/themes/`: the admin turns them on and sets their accounts.
export default defineConfig(
  modulerMedusaConfig({
    modules: loadModules(root),
    themes: loadThemes(root),
    onError: reportError,
  }),
);
