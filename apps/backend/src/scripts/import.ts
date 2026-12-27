import type { ExecArgs } from "@medusajs/framework/types";
import type { StoreFileKind } from "@modulerjs/config";
import { importStoreFile } from "@modulerjs/core/services/transfer/import";

/**
 * Add the products, the pages and the customers of a file, or update them. `./moduler import`
 * runs it.
 *
 * @param args Medusa's container, the full path of the file, and the kind to take alone, if any.
 * @throws If the file is not valid; the message lists each problem.
 */
export default async function importFile({ container, args }: ExecArgs): Promise<void> {
  await importStoreFile(container, args[0]!, args[1] as StoreFileKind | undefined);
}
