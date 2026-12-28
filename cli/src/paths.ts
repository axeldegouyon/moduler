import { chmodSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";

/** The variables of the store, with its secrets. */
export const ENV_FILE = "local/.env";
/** What the commands keep between two runs, and their work in progress. */
const STATE = "local/state";
/** The work in progress of a command. */
const WORK = "work";
/** The backups that stay on this server. */
export const BACKUPS = "local/backups";

/**
 * Get the folder of what the commands keep. Nobody else on this server can open it: it has secrets,
 * and a folder where the user of the containers writes.
 *
 * @param root The folder of the store.
 * @returns The folder, which exists.
 */
export function stateFolder(root: string): string {
  return closedFolder(join(root, STATE));
}

/** @param root The folder of the store. @returns What the admin reads of `./moduler apply`. */
export const stateFile = (root: string): string => join(root, STATE, "apply/state/state.json");

/** @param root The folder of the store. @returns The folder of its backups, which exists. */
export function backupsFolder(root: string): string {
  return closedFolder(join(root, BACKUPS));
}

/**
 * Create a folder for the work of one command, on the same disk as the store.
 *
 * @param root The folder of the store.
 * @param name What it is for.
 * @returns The folder. The one who asks for it deletes it.
 */
export function workFolder(root: string, name: string): string {
  return mkdtempSync(join(closedFolder(join(stateFolder(root), WORK)), `${name}-`));
}

/** @param root The folder of a store on which no command works. Delete what a stopped one left. */
export function clearWork(root: string): void {
  rmSync(join(stateFolder(root), WORK), { recursive: true, force: true });
}

/** @param folder A folder. @returns It, which exists and only its owner can open. */
function closedFolder(folder: string): string {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  // It may have been made by something else, such as Docker for a volume or a copy by hand.
  chmodSync(folder, 0o700);
  return folder;
}
