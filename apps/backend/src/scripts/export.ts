import type { ExecArgs } from "@medusajs/framework/types";
import { exportStoreFile } from "@modulerjs/core/services/transfer/export";

/**
 * Write the products, the pages and the customers of the store to a file, with the pictures next
 * to it. `npm run export <file>` runs it.
 *
 * @param args Medusa's container, and the full path of the file.
 * @throws If the file cannot be written.
 */
export default async function exportFile({ container, args }: ExecArgs): Promise<void> {
  await exportStoreFile(container, args[0]!);
}
