import { linkSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { CommandError } from "../errors.ts";
import { clearWork, stateFolder } from "../store/paths.ts";

const LOOK_EVERY_MS = 2000;

/** @param id A process. @returns Whether it still runs. */
export function isRunning(id: number): boolean {
  // After a power cut, a lock can be empty. And 0 would stand for this process and its group.
  if (!(id > 0)) return false;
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
        `Another command works on this store (process ${owner}). If it does not, delete the files ${file}*.`,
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
  const mine = `${file}.${process.pid}`;
  const cleaning = `${file}.old`;
  writeFileSync(mine, String(process.pid));
  try {
    while (!link(mine, file)) {
      const owner = ownerOf(file);
      // It ended since.
      if (owner === null) continue;
      if (isRunning(owner)) return owner;
      // The one that wrote it was stopped before its end. One command at a time deletes such a
      // lock: a second one would delete the lock that the first one takes next.
      if (link(mine, cleaning)) {
        const last = ownerOf(file);
        if (last !== null && !isRunning(last)) rmSync(file, { force: true });
        rmSync(cleaning, { force: true });
      } else {
        const cleaner = ownerOf(cleaning);
        if (cleaner !== null) return cleaner;
      }
    }
    return null;
  } finally {
    rmSync(mine, { force: true });
  }
}

/**
 * Give a file a second name. Unlike a new file, which is empty at first, it is complete at once.
 *
 * @param file The file.
 * @param name The second name.
 * @returns False when something has this name already.
 */
function link(file: string, name: string): boolean {
  try {
    linkSync(file, name);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw error;
  }
}

/** @param file A lock. @returns The process that it names; null when it is gone. */
function ownerOf(file: string): number | null {
  try {
    return Number(readFileSync(file, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}
