import type { MedusaContainer } from "@medusajs/framework/types";
import type { SettingValues } from "@modulerjs/config";
import { SETTINGS_MODULE } from "../../modules/settings";
import type SettingsModuleService from "../../modules/settings/service";
import { getBaseConfig, getRuntime } from "../../runtime";
import { StoreSetup } from "./store-setup";

export interface StoreTargets {
  /** The key that identifies the storefront; it is public by design. */
  publishableKey: string;
  salesChannelId: string;
  locationId: string;
  shippingProfileId: string;
  supplierId: string;
}

/**
 * Prepare the store: write the settings that the database does not have yet, choose its first
 * supplier, then apply the store config: regions, taxes, languages, shipping options and the storefront's key.
 * It runs at every deployment, changes nothing when the config did not change, and never
 * touches a product.
 *
 * @param container Medusa's container.
 * @param answers What the operator said when they opened the store, by setting. A setting that
 *   is already in the database is left as it is.
 * @returns What a catalog is attached to.
 * @throws {SettingsError} If an answer is not accepted.
 * @throws If the supplier's rates cannot be read and none were read before.
 */
export async function setupStore(
  container: MedusaContainer,
  answers: SettingValues = {},
): Promise<StoreTargets> {
  const settings = container.resolve<SettingsModuleService>(SETTINGS_MODULE);
  const { refused } = await settings.fill(getBaseConfig(container), answers);
  const { config, suppliers, supplierSync, supply, logger } = await getRuntime(container);
  if (refused.length > 0) {
    logger.warn(
      `These settings are no longer accepted, so their default is used: ${refused.join(", ")}`,
    );
  }
  const supplier = await suppliers.ensureActive();
  try {
    await supplierSync.syncRates();
  } catch (error) {
    // A supplier that is down must not stop a deployment: the last rates still serve checkout.
    const known = await supply.listSupplierShippingMethods({ supplier_id: supplier.id });
    if (known.length === 0) throw error;
    logger.warn("The supplier's rates could not be read; the previous ones are kept");
  }
  const setup = new StoreSetup(container, config, supplier.ship_from_country);
  return {
    ...(await setup.run()),
    supplierId: supplier.id,
    shippingProfileId: await setup.ensureShippingProfile(),
  };
}
