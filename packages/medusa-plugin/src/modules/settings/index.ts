import { Module } from "@medusajs/framework/utils";
import SettingsModuleService from "./service";

/** Medusa has a module named "settings" too, for the lists of its admin. */
export const SETTINGS_MODULE = "storeSettings";

export default Module(SETTINGS_MODULE, { service: SettingsModuleService });
