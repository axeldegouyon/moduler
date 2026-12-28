import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { CommandError } from "./env-file.ts";
import { clearWork, stateFolder } from "./paths.ts";

const LOOK_EVERY_MS = 2000;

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

/** @param root The folder of the store. @returns The file that names the command at work. */
const lockOf = (root: string) => join(stateFolder(root), "lock");

/**
 * Work on a store alone: an update started by GitHub, an operator on the server and the admin
 * could change the same folders together.
 *
 * @param root The folder of the store.
 * @param work What to do.
 * @param isPatient Whether it waits for the end of another command, instead of giving up.
 * @returns What it returns.
 * @throws {CommandError} If another command works on the store.
 */
export async function alone<T>(root: string, work: () => Promise<T>, isPatient = false) {
  const file = lockOf(root);
  for (let owner = take(file); owner; owner = take(file)) {
    if (!isPatient) {
      throw new CommandError(
        `Another command works on this store (process ${owner}). If it does not, delete ${file}.`,
      );
    }
    await sleep(LOOK_EVERY_MS);
  }
  try {
    clearWork(root);
    return await work();
  } finally {
    rmSync(file, { force: true });
  }
}

/** @param file The lock. @returns The command that has it already; null once it is taken. */
function take(file: string): number | null {
  const write = () => writeFileSync(file, String(process.pid), { flag: "wx" });
  try {
    write();
    return null;
  } catch {
    const owner = Number(readFileSync(file, "utf8"));
    if (owner > 0 && isRunning(owner)) return owner;
    // The one that wrote it was stopped before its end.
    rmSync(file, { force: true });
    write();
    return null;
  }
}
