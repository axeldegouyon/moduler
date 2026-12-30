import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { CommandError } from "../errors.ts";
import { isRunning } from "./lock.ts";
import { stateFolder } from "../store/paths.ts";

const LOOK_EVERY_MS = 200;
const STOP_MS = 20_000;

/** Programs that run. */
export interface Running {
  /** Once they all ended: whether they did what they had to. */
  ended: Promise<boolean>;
  /** Ask them to end. */
  stop: () => void;
}

/**
 * The files through which `npm stop` reaches the store, from any terminal. It asks the program that
 * started the apps, instead of looking for them: a process or a port could belong to something else.
 *
 * @param root The folder of the store.
 * @returns The file that names the program at work, and the name it gets when it has to stop.
 */
const filesOf = (root: string) => {
  const folder = stateFolder(root);
  return { running: join(folder, "running"), stopping: join(folder, "stopping") };
};

/** @param file A file of {@link filesOf}. @returns The process that it names, if it still runs. */
function ownerOf(file: string): number | null {
  if (!existsSync(file)) return null;
  const owner = Number(readFileSync(file, "utf8"));
  return isRunning(owner) ? owner : null;
}

/**
 * Run the apps of a store on this computer, until they end or {@link stopApps} asks.
 *
 * @param root The folder of the store.
 * @param steps What to start, one step after the other. One that fails is the last.
 * @returns Whether everything went well, or stopped because somebody asked.
 * @throws {CommandError} If the store runs already.
 */
export async function runApps(root: string, steps: readonly (() => Running)[]): Promise<boolean> {
  const { running, stopping } = filesOf(root);
  const owner = ownerOf(running) ?? ownerOf(stopping);
  if (owner) throw new CommandError(`The store runs already (process ${owner}). Stop it: npm stop`);
  rmSync(stopping, { force: true });
  writeFileSync(running, String(process.pid));
  let current: Running | undefined;
  let isAsked = false;
  const look = setInterval(() => {
    if (isAsked || !existsSync(stopping)) return;
    isAsked = true;
    current?.stop();
  }, LOOK_EVERY_MS);
  try {
    for (const start of steps) {
      if (isAsked) break;
      current = start();
      if (!(await current.ended)) return isAsked;
    }
    return true;
  } finally {
    clearInterval(look);
    rmSync(running, { force: true });
    rmSync(stopping, { force: true });
  }
}

/**
 * Stop the apps that {@link runApps} started, and wait for their end.
 *
 * @param root The folder of the store.
 * @param log Tells the developer what happens.
 * @throws {CommandError} If they do not end.
 */
export async function stopApps(root: string, log: (line: string) => void): Promise<void> {
  const { running, stopping } = filesOf(root);
  const owner = ownerOf(running) ?? ownerOf(stopping);
  if (!owner) return log("The store does not run");
  if (existsSync(running)) renameSync(running, stopping);
  const deadline = Date.now() + STOP_MS;
  while (ownerOf(stopping)) {
    if (Date.now() > deadline) {
      throw new CommandError(
        `The store does not stop. End the process ${owner}; if it is something else, delete ${stopping}.`,
      );
    }
    await sleep(LOOK_EVERY_MS);
  }
  log("The store is stopped");
}
