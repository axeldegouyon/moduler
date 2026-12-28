import type { ExecArgs } from "@medusajs/framework/types";
import { MedusaError } from "@medusajs/framework/utils";
import { runCommand } from "@moduler/core/services/commands/run-command";

/**
 * Do what a command of `./moduler` asks the store for, such as `activate`, `list` or `import`.
 * `STORE_COMMAND` says what, as JSON: the arguments of a program show to everyone on a server.
 *
 * @param args Medusa's container.
 * @throws If something unexpected happens. A refusal of the store is only told to the operator.
 */
export default async function command({ container }: ExecArgs): Promise<void> {
  const input: unknown = JSON.parse(process.env.STORE_COMMAND ?? "{}");
  try {
    await runCommand(container, input, (line) => console.log(line));
  } catch (error) {
    if (!MedusaError.isMedusaError(error)) throw error;
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}
