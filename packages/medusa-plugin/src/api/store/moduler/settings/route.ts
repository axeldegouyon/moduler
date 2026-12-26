import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { publicSettings } from "@modulerjs/config";
import { SETTINGS_MODULE } from "../../../../modules/settings";
import type SettingsModuleService from "../../../../modules/settings/service";

/** Give the settings that the storefront shows. It keeps them until one of them changes. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const settings = req.scope.resolve<SettingsModuleService>(SETTINGS_MODULE);
  res.json(publicSettings(await settings.latest()));
}
