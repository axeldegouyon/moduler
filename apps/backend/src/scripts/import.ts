import { isAbsolute, join } from "node:path";
import type { ExecArgs } from "@medusajs/framework/types";
import { importCatalogFile } from "@modulerjs/core/services/store/import";
import { root } from "../env";

/**
 * Import a catalog file with the pictures next to it. A product or a variant that exists is
 * replaced by what the file says; the others are left alone.
 *
 * Usage: npm run import -- local/catalog.json
 *
 * @param args Medusa's container, and the path of the file from the root of the repo.
 * @throws If no file is given, or it is not a valid catalog.
 */
export default async function importFile({ container, args }: ExecArgs): Promise<void> {
  const [file] = args;
  if (!file) throw new Error("Name the catalog to import: npm run import -- local/catalog.json");
  const report = await importCatalogFile(container, isAbsolute(file) ? file : join(root, file));
  container.resolve("logger").info(`Products imported: ${JSON.stringify(report)}`);
}
