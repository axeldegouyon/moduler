import "./src/env";
import { defineConfig } from "@medusajs/framework/utils";
import { modulerMedusaConfig } from "@modulerjs/medusa-plugin/config/medusa";
import config from "@store/settings";
import { emails } from "./src/emails";
import { reportError } from "./src/error-tracker";
import { integrations } from "./src/integrations";
import { supplierConnectors } from "./src/suppliers";

export default defineConfig(
  modulerMedusaConfig({ config, supplierConnectors, integrations, emails, onError: reportError }),
);
