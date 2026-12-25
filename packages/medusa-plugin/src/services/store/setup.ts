import type { MedusaContainer } from "@medusajs/framework/types";
import { getRuntime } from "../../runtime";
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
 * Apply the store config: regions, taxes, languages, shipping options and the storefront's key.
 * It runs at every deployment, changes nothing when the config did not change, and never
 * touches a product.
 *
 * @param container Medusa's container.
 * @returns What a catalog is attached to.
 * @throws If the supplier's rates cannot be read and none were read before.
 */
export async function setupStore(container: MedusaContainer): Promise<StoreTargets> {
  const { config, supplierSync, supply, logger } = getRuntime(container);
  const supplierId = await supplierSync.ensureSupplier();
  try {
    await supplierSync.syncRates();
  } catch (error) {
    // A supplier that is down must not stop a deployment: the last rates still serve checkout.
    const known = await supply.listSupplierShippingMethods({ supplier_id: supplierId });
    if (known.length === 0) throw error;
    logger.warn("The supplier's rates could not be read; the previous ones are kept");
  }
  const setup = new StoreSetup(container, config);
  return {
    ...(await setup.run()),
    supplierId,
    shippingProfileId: await setup.ensureShippingProfile(),
  };
}
