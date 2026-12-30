import {
  createReadStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { Unzip, UnzipInflate } from "fflate";
import { fullPath } from "../server/backend.ts";
import { EnvFile } from "./env-file.ts";
import { CommandError } from "../errors.ts";
import { BACKUPS, backupsFolder } from "./paths.ts";
import type { Runner } from "../server/runner.ts";
import type { Stack } from "../server/stack.ts";

/** What a backup starts with: the variables of the store, then its themes and its modules. */
export const [ENV, CODE] = ["env", "code"] as const;
/** Why a command makes a backup by itself. */
export type Reason = "update" | "modules" | "restore";
/** How many of each reason stay on the server. Those that a person asked for all stay. */
const KEPT = 3;
/** The name of a backup that a person asked for, which only has a date. */
const BY_PERSON = /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.zip$/;

/** The backups of a store that stay on its server, as .zip files. */
export class Backups {
  readonly #root: string;
  readonly #runner: Runner;
  readonly #log: (line: string) => void;

  /**
   * @param root The folder of the store.
   * @param runner Runs tar.
   * @param log Tells the operator what happens.
   */
  constructor(root: string, runner: Runner, log: (line: string) => void) {
    this.#root = root;
    this.#runner = runner;
    this.#log = log;
  }

  /**
   * Make a backup.
   *
   * @param copy A folder with the {@link ENV} and the {@link CODE} of the store.
   * @param stack Where the data is.
   * @param about Where it goes, if a person says it, or why a command makes it by itself.
   * @returns The file, as the operator would type it.
   * @throws {CommandError} If the file exists already, or the data cannot be read.
   */
  async save(
    copy: string,
    stack: Pick<Stack, "export">,
    { path, reason }: { path?: string; reason?: Reason } = {},
  ): Promise<string> {
    const stamp = new Date().toISOString().slice(0, 19).replaceAll(":", "-");
    const name = path ?? `${BACKUPS}/${stamp}${reason ? `-${reason}` : ""}.zip`;
    const file = path ? fullPath(path) : join(backupsFolder(this.#root), name.split("/").at(-1)!);
    if (!file.endsWith(".zip")) throw new CommandError("Give the name of a .zip file.");
    if (existsSync(file)) throw new CommandError(`${name} exists already: give another name.`);
    this.#log(`Saving the store in ${name}`);
    mkdirSync(dirname(file), { recursive: true });
    const [first, unfinished] = [join(copy, "first.tar"), `${file}.part`];
    try {
      await this.#runner.run(["tar", "-c", "-f", first, "-C", copy, ENV, CODE]);
      // The files that people upload are not at risk when only the code changes.
      const withUploads = !reason || reason === "restore";
      await stack.export(unfinished, first, withUploads);
      renameSync(unfinished, file);
    } finally {
      rmSync(first, { force: true });
      rmSync(unfinished, { force: true });
    }
    if (reason) this.#forgetOld(reason);
    return name;
  }

  /**
   * Find a backup to restore.
   *
   * @param path What the operator typed; the last one that a person asked for by default.
   * @returns The file.
   * @throws {CommandError} If there is none.
   */
  find(path?: string): string {
    if (path) {
      const file = fullPath(path);
      if (existsSync(file)) return file;
      const known = this.#names().join(", ") || "none";
      throw new CommandError(`There is no file ${path}. Those of ${BACKUPS}: ${known}`);
    }
    const last = this.#names().findLast((name) => BY_PERSON.test(name));
    if (last) return join(backupsFolder(this.#root), last);
    throw new CommandError(
      `There is no backup in ${BACKUPS}. Give the path of one, or --external for the last one off this server.`,
    );
  }

  #forgetOld(reason: Reason): void {
    const old = this.#names().filter((name) => name.endsWith(`-${reason}.zip`));
    for (const name of old.slice(0, -KEPT)) rmSync(join(backupsFolder(this.#root), name));
  }

  /** @returns The files of the folder, the last one last. */
  #names(): string[] {
    return readdirSync(backupsFolder(this.#root))
      .filter((name) => name.endsWith(".zip"))
      .sort();
  }
}

/**
 * Read the variables, the themes and the modules of a backup. They come first in the file, so the
 * data after them, which can be very large, is not read.
 *
 * @param file The backup.
 * @param folder Receives the {@link CODE}.
 * @returns The variables.
 * @throws {CommandError} If the file is no backup of a store.
 */
export async function readBackup(file: string, folder: string): Promise<EnvFile> {
  let isOver = false;
  const unzip = new Unzip();
  unzip.register(UnzipInflate);
  unzip.onfile = (entry) => {
    const { name } = entry;
    if (name !== ENV && !name.startsWith(`${CODE}/`)) isOver = true;
    if (isOver || name.endsWith("/")) return;
    const target = resolve(folder, name);
    if (!target.startsWith(`${folder}${sep}`)) throw new CommandError("This backup is not safe.");
    const parts: Uint8Array[] = [];
    entry.ondata = (error, part, isLast) => {
      if (error) throw error;
      parts.push(part);
      if (!isLast) return;
      mkdirSync(dirname(target), { recursive: true });
      // The user of the containers reads the themes and the modules, but not the secrets.
      writeFileSync(target, Buffer.concat(parts), { mode: name === ENV ? 0o600 : 0o644 });
    };
    entry.start();
  };
  try {
    for await (const part of createReadStream(file)) {
      unzip.push(part as Buffer);
      if (isOver) break;
    }
    mkdirSync(join(folder, CODE), { recursive: true });
    return new EnvFile(readFileSync(join(folder, ENV), "utf8"));
  } catch (error) {
    if (error instanceof CommandError) throw error;
    throw new CommandError(`${file} is no backup of a store, or it is damaged.`, { cause: error });
  }
}
