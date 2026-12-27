import type { ExecArgs } from "@medusajs/framework/types";
import { getRuntime } from "@modulerjs/core/runtime";

/**
 * Delete the data of themes and modules, with their own `remove.ts`. `./moduler remove` runs it.
 *
 * @param args Medusa's container, and the folders of the themes and the modules.
 * @throws If the store works with one of them, or a script fails.
 */
export default async function removeData({ container, args }: ExecArgs): Promise<void> {
  const { packageScripts, logger } = await getRuntime(container);
  for (const folder of args) {
    await packageScripts.remove(folder);
    logger.info(`The data of ${folder} is deleted`);
  }
}
