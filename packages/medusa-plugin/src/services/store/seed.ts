import type { MedusaContainer } from "@medusajs/framework/types";
import { getRuntime } from "../../runtime";
import { CatalogImport, type ImportReport } from "./catalog-import";
import { StoreSetup } from "./store-setup";

/**
 * Prepare a store from its config and its catalog. Running it again changes nothing, so it
 * can run at every deployment.
 *
 * @param container Medusa's container.
 * @param catalog The catalog seed.
 * @returns The storefront's publishable key and what was imported.
 * @throws If the supplier's rates cannot be read or the seed is invalid.
 */
export async function seedStore(
  container: MedusaContainer,
  catalog: unknown,
): Promise<ImportReport & { publishableKey: string }> {
  const { config, supplierSync } = getRuntime(container);
  await supplierSync.syncRates();
  const setup = new StoreSetup(container, config);
  const { publishableKey, salesChannelId, locationId } = await setup.run();
  const report = await new CatalogImport(container, {
    salesChannelId,
    locationId,
    shippingProfileId: await setup.ensureShippingProfile(),
    supplierId: await supplierSync.ensureSupplier(),
    locales: config.locales,
    defaultLocale: config.defaultLocale,
  }).run(catalog);
  return { ...report, publishableKey };
}
