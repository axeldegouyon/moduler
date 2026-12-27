import type { ExecArgs } from "@medusajs/framework/types";
import { importStoreFile } from "@modulerjs/core/services/transfer/import";

/**
 * Add the products, the pages and the customers of a file, or update them. `npm run import <file>`
 * runs it.
 *
 * @param args Medusa's container, and the full path of the file.
 * @throws If the file is not valid; the message lists each problem.
 */
export default async function importFile({ container, args }: ExecArgs): Promise<void> {
  await importStoreFile(container, args[0]!);
}
