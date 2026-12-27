import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { backendHere } from "./backend.ts";
import { CommandError } from "./env-file.ts";
import type { Runner } from "./runner.ts";
import type { FileKind, Stack } from "./stack.ts";

/** Where the products, the pages and the customers go to, or come from. */
type Containers = Pick<Stack, "importFile" | "exportFile">;

/** Moves products, pages and customers between a store and a file, with the pictures next to it. */
export class Transfer {
  readonly #root: string;
  readonly #runner: Runner;
  readonly #containers: Containers | null;
  readonly #log: (line: string) => void;

  /**
   * @param root The folder of the store.
   * @param runner Runs npm and tar.
   * @param containers The store that runs on this server; null on the computer of a developer.
   * @param log Tells the operator what happens.
   */
  constructor(
    root: string,
    runner: Runner,
    containers: Containers | null,
    log: (line: string) => void,
  ) {
    this.#root = root;
    this.#runner = runner;
    this.#containers = containers;
    this.#log = log;
  }

  /**
   * Add what a file holds to the store, or update it.
   *
   * @param path The file, from the folder of the operator.
   * @param kind What to take of it; everything by default.
   * @throws {CommandError} If it is not a file of this kind, or the store refuses it.
   */
  async import(path: string, kind?: FileKind): Promise<void> {
    const file = this.#fileOf(path);
    if (!existsSync(file)) throw new CommandError(`There is no file ${path}.`);
    const pictures = picturesOf(file);
    if (!this.#containers) return this.#runHere("import", file, kind);
    await this.#withArchive(async (archive) => {
      const folder = dirname(file);
      // The store names those that are missing.
      const known = pictures.filter((picture) => existsSync(join(folder, picture)));
      const names = [basename(file), ...known];
      await this.#runner.run(["tar", "-c", "-f", archive, "-C", folder, "--", ...names]);
      await this.#containers!.importFile(archive, basename(file), kind);
    });
  }

  /**
   * Write what the store holds to a new file.
   *
   * @param path The file, from the folder of the operator.
   * @param kind What to write; everything by default.
   * @throws {CommandError} If it exists already, or cannot be written.
   */
  async export(path: string, kind?: FileKind): Promise<void> {
    const file = this.#fileOf(path);
    if (existsSync(file)) throw new CommandError(`${path} exists already: give another name.`);
    mkdirSync(dirname(file), { recursive: true });
    if (this.#containers) {
      await this.#withArchive(async (archive) => {
        await this.#containers!.exportFile(archive, basename(file), kind);
        const options = ["--no-same-owner", "-C", dirname(file)];
        await this.#runner.run(["tar", "-x", "-f", archive, ...options]);
      });
    } else await this.#runHere("export", file, kind);
    const isPrivate = !kind || kind === "customer";
    const warning = isPrivate ? " It can hold the names and the addresses of your customers." : "";
    this.#log(`${path} is written.${warning}`);
  }

  /** @param path What the operator typed. @returns The file. @throws {CommandError} If it is not JSON. */
  #fileOf(path: string): string {
    if (!path.endsWith(".json")) throw new CommandError("Give the name of a .json file.");
    // The shell leaves "~" as it is between quotes.
    return resolve(path.replace(/^~(?=\/)/, homedir()));
  }

  /** Run a script of the backend that is installed in this folder. */
  async #runHere(script: "import" | "export", file: string, kind?: FileKind): Promise<void> {
    await backendHere(this.#runner)(script, kind ? [file, kind] : [file]);
  }

  /** @param work Works with an archive, which only the operator can read, and which goes after. */
  async #withArchive(work: (archive: string) => Promise<void>): Promise<void> {
    const parent = join(this.#root, ".store");
    mkdirSync(parent, { recursive: true, mode: 0o700 });
    const folder = mkdtempSync(join(parent, "data-"));
    try {
      await work(join(folder, "data.tar"));
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  }
}

/** @param file A file of a store. @returns The paths of its pictures, from its folder. */
function picturesOf(file: string): string[] {
  let data: { products?: { images?: unknown }[]; pictures?: { file?: unknown }[] };
  try {
    data = JSON.parse(readFileSync(file, "utf8")) as typeof data;
  } catch {
    throw new CommandError(`${basename(file)} is not a valid JSON file.`);
  }
  const paths = [
    ...listOfRows(data?.products).flatMap(({ images }) => listOfRows(images)),
    ...listOfRows(data?.pictures).map((picture) => picture.file),
  ];
  const isInside = (path: unknown): path is string =>
    typeof path === "string" && !URL.canParse(path) && !path.split("/").includes("..");
  return [...new Set(paths.filter(isInside))];
}

/** @param value What a file says, which nothing checked yet. @returns It, or an empty list. */
function listOfRows(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
}
