import type { ExecArgs } from "@medusajs/framework/types";
import type { StoreFileKind } from "@modulerjs/config";
import { exportStoreFile } from "@modulerjs/core/services/transfer/export";

/**
 * Write the products, the pages and the customers of the store to a file, with the pictures next
 * to it. `./moduler export` runs it.
 *
 * @param args Medusa's container, the full path of the file, and the kind to write alone, if any.
 * @throws If the file cannot be written.
 */
export default async function exportFile({ container, args }: ExecArgs): Promise<void> {
  await exportStoreFile(container, args[0]!, args[1] as StoreFileKind | undefined);
}
