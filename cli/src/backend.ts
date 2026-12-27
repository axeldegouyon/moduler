import type { Runner } from "./runner.ts";

/** Runs a script of `apps/backend/src/scripts/`, in a container or in this folder. */
export type RunScript = (name: string, args: readonly string[]) => Promise<void>;

/**
 * Work with the backend that is installed in this folder, on the computer of a developer.
 *
 * @param runner Runs npm.
 * @returns What runs its scripts.
 */
export function backendHere(runner: Runner): RunScript {
  return async (name, args) => {
    const command = ["medusa", "exec", `./src/scripts/${name}.ts`, ...args];
    await runner.run(["npm", "exec", "--no", "--workspace", "backend", "--", ...command]);
  };
}
