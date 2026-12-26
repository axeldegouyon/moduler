import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import type { MedusaContainer } from "@medusajs/framework/types";
import { Modules } from "@medusajs/framework/utils";
import { getRuntime } from "../../runtime";
import { CatalogImport, type ImportReport } from "./catalog-import";
import { CatalogPictures } from "./catalog-pictures";
import { setupStore } from "./setup";

/**
 * Import a catalog. Products are matched by handle and variants by SKU: what the catalog names
 * is created or replaced, and the rest of the store stays as it is.
 *
 * @param container Medusa's container.
 * @param catalog The content of the catalog file.
 * @param folder Where the pictures that the catalog gives as paths are.
 * @returns How many products were created and updated.
 * @throws If the catalog is not valid or a picture cannot be read.
 */
export async function importCatalog(
  container: MedusaContainer,
  catalog: unknown,
  folder: string = process.cwd(),
): Promise<ImportReport> {
  const { config, storefrontCache } = await getRuntime(container);
  const targets = await setupStore(container);
  const report = await new CatalogImport(
    container,
    {
      ...targets,
      locales: config.locales,
      defaultLocale: config.defaultLocale,
      noticeDays: config.subscriptions.noticeDays,
    },
    new CatalogPictures(container, folder),
  ).run(catalog);
  // A script ends before the events of its changes are handled.
  await storefrontCache.expireCatalog();
  return report;
}

/**
 * Import a catalog file, with the pictures next to it.
 *
 * @param container Medusa's container.
 * @param file The path of the JSON file.
 * @param options Whether to stop when the store already sells something, for sample products.
 * @returns How many products were created and updated, or null when nothing was imported.
 * @throws If the file cannot be read, or the catalog is not valid.
 */
export async function importCatalogFile(
  container: MedusaContainer,
  file: string,
  options: { onlyWhenEmpty?: boolean } = {},
): Promise<ImportReport | null> {
  if (options.onlyWhenEmpty) {
    const products = await container
      .resolve(Modules.PRODUCT)
      .listProducts({}, { take: 1, select: ["id"] });
    if (products.length > 0) return null;
  }
  const path = resolve(file);
  return importCatalog(container, JSON.parse(await readFile(path, "utf8")), dirname(path));
}
