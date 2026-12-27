import type { ExecArgs } from "@medusajs/framework/types";
import { getRuntime } from "@modulerjs/core/runtime";

/**
 * Turn modules on or off, with the accounts that they have. `./moduler on` and `./moduler off` run
 * it.
 *
 * @param args Medusa's container, then "on" or "off", and the folders of the modules.
 * @throws If one of them is not installed, has no complete account, or cannot be turned off.
 */
export default async function turn({ container, args }: ExecArgs): Promise<void> {
  const [state, ...folders] = args;
  const { modules, logger } = await getRuntime(container);
  for (const folder of folders) {
    await modules.turn(folder, state === "on", null);
    logger.info(`${folder} is ${state}`);
  }
}
