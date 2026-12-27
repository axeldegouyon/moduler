import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CommandError } from "./env-file.ts";

/** @param id A process. @returns Whether it still runs. */
function isRunning(id: number): boolean {
  try {
    process.kill(id, 0);
    return true;
  } catch (error) {
    // It runs, and belongs to somebody else.
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** @param root The folder of the store. @returns Whether a command works on it. */
export function isBusy(root: string): boolean {
  try {
    const owner = Number(readFileSync(join(root, ".store/lock"), "utf8"));
    return owner > 0 && isRunning(owner);
  } catch {
    return false;
  }
}

/**
 * Work on a store alone: an update started by GitHub, an operator on the server and the admin
 * could change the same folders together.
 *
 * @param root The folder of the store.
 * @param work What to do.
 * @returns What it returns.
 * @throws {CommandError} If another command works on the store.
 */
export async function alone<T>(root: string, work: () => Promise<T>): Promise<T> {
  const folder = join(root, ".store");
  const file = join(folder, "lock");
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const take = () => writeFileSync(file, String(process.pid), { flag: "wx" });
  try {
    take();
  } catch {
    const owner = Number(readFileSync(file, "utf8"));
    if (owner > 0 && isRunning(owner)) {
      throw new CommandError(
        `Another command works on this store (process ${owner}). If it does not, delete .store/lock.`,
      );
    }
    // The one that wrote it was stopped before its end.
    rmSync(file, { force: true });
    take();
  }
  try {
    return await work();
  } finally {
    rmSync(file, { force: true });
  }
}
