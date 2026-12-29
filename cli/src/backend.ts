import { existsSync, mkdirSync, readFileSync, rmSync, statSync, symlinkSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, normalize, resolve } from "node:path";
import { CommandError } from "./env-file.ts";
import { workFolder } from "./paths.ts";
import type { Removal } from "./packages.ts";
import type { Runner } from "./runner.ts";
import type { Stack } from "./stack.ts";

/** The types of content that a file can hold. */
export const CONTENT_TYPES = ["category", "product", "page", "account"] as const;
type ContentType = (typeof CONTENT_TYPES)[number];

/** A file that the operator names, and what it holds. */
export interface ContentFile {
  type: ContentType;
  path: string;
}

/** What the backend can do for a command: `commands/schema` of `@moduler/core` reads it. */
export type StoreCommand =
  | {
      action: "turn";
      isOn: boolean;
      modules: string[];
      theme?: string;
      products: string[];
      pages: string[];
      features: string[];
    }
  | {
      action: "remove";
      products: string[];
      categories: string[];
      pages: string[];
      accounts: string[];
      isErased: boolean;
    }
  | { action: "list"; types: string[] }
  | { action: "remove-packages"; folders: string[]; keepsData: boolean }
  | { action: "import" | "export"; files: ContentFile[] };

/** Port to the backend of the store: in a container, or in this folder. */
export interface Backend {
  /** @param command What to do. @throws {CommandError} If the store refuses. */
  run(command: StoreCommand): Promise<void>;
  /** @param files Files that exist, with their full paths. */
  import(files: readonly ContentFile[]): Promise<void>;
  /** @param files Files to write, with their full paths. */
  export(files: readonly ContentFile[]): Promise<void>;
}

/**
 * Give a command to a script of the backend. It goes through a variable, because every user of a
 * server can read the arguments of a program. The backend only tells what the operator asked for.
 *
 * @param command What to do.
 * @returns The variables of the script.
 */
export const variablesFor = (command: StoreCommand): Record<string, string> => ({
  STORE_COMMAND: JSON.stringify(command),
  LOG_LEVEL: "error",
});

/**
 * Run the remove scripts of themes and modules: only they know what else goes with the code.
 *
 * @param removed What goes.
 * @returns The commands that do it, one for the packages whose data stays and one for the others.
 */
export function removalOf(removed: readonly Removal[]): StoreCommand[] {
  return [true, false].flatMap((keepsData) => {
    const folders = removed.filter((one) => one.keepsData === keepsData).map((one) => one.folder);
    return folders.length > 0 ? [{ action: "remove-packages", folders, keepsData }] : [];
  });
}

/** The backend writes why, before it stops. */
export const REFUSED = "The store could not do it: the reason is above.";

/** The backend that is installed in this folder, on the computer of a developer. */
export class LocalBackend implements Backend {
  readonly #runner: Runner;

  /** @param runner Runs npm. */
  constructor(runner: Runner) {
    this.#runner = runner;
  }

  /** @inheritdoc */
  async run(command: StoreCommand): Promise<void> {
    // Without --silent, npm shows the script before what the store says.
    await this.#runner.run(["npm", "run", "--silent", "--workspace", "core", "command"], {
      env: variablesFor(command),
      failure: REFUSED,
    });
  }

  /** @inheritdoc */
  import(files: readonly ContentFile[]): Promise<void> {
    return this.run({ action: "import", files: [...files] });
  }

  /** @inheritdoc */
  export(files: readonly ContentFile[]): Promise<void> {
    return this.run({ action: "export", files: [...files] });
  }
}

/** The backend of the store that runs in the containers of this server. */
export class ContainerBackend implements Backend {
  readonly #root: string;
  readonly #runner: Runner;
  readonly #stack: Pick<Stack, "command" | "importFiles" | "exportFiles">;

  /** @param root The folder of the store. @param runner Runs tar. @param stack The containers. */
  constructor(
    root: string,
    runner: Runner,
    stack: Pick<Stack, "command" | "importFiles" | "exportFiles">,
  ) {
    this.#root = root;
    this.#runner = runner;
    this.#stack = stack;
  }

  /** @inheritdoc */
  run(command: StoreCommand): Promise<void> {
    return this.#stack.command(command);
  }

  /** @inheritdoc */
  async import(files: readonly ContentFile[]): Promise<void> {
    await this.#withFolder(async (folder) => {
      // Two files can have the same name, or a picture of the same name: each one has a folder.
      const inside = files.map(({ type, path }, index) => {
        const name = basename(path);
        for (const file of new Set([name, ...picturesOf(path)])) {
          const target = join(folder, String(index), file);
          mkdirSync(dirname(target), { recursive: true });
          symlinkSync(join(dirname(path), file), target);
        }
        return { type, path: `${index}/${name}` };
      });
      const archive = join(folder, "data.tar");
      const folders = files.map((_, index) => String(index));
      await this.#runner.run(["tar", "-c", "-h", "-f", archive, "-C", folder, ...folders]);
      await this.#stack.importFiles(archive, inside);
    });
  }

  /** @inheritdoc */
  async export(files: readonly ContentFile[]): Promise<void> {
    await this.#withFolder(async (folder) => {
      const archive = join(folder, "data.tar");
      const inside = files.map(({ type, path }, index) => ({
        type,
        path: `${index}/${basename(path)}`,
      }));
      await this.#stack.exportFiles(archive, inside);
      for (const [index, { path }] of files.entries()) {
        const options = ["--no-same-owner", "--strip-components=1", "-C", dirname(path)];
        await this.#runner.run(["tar", "-x", "-f", archive, ...options, String(index)]);
      }
    });
  }

  /** @param work Works in a folder that only the operator can read, and which goes after. */
  async #withFolder(work: (folder: string) => Promise<void>): Promise<void> {
    const folder = workFolder(this.#root, "data");
    try {
      await work(folder);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  }
}

/**
 * Find the files of an import.
 *
 * @param files What the operator typed, from their folder.
 * @returns Them, with their full paths.
 * @throws {CommandError} If one of them is missing, or holds no JSON.
 */
export function filesToRead(files: readonly ContentFile[]): ContentFile[] {
  return files.map(({ type, path }) => {
    const file = fileOf(path);
    if (!existsSync(file)) throw new CommandError(`There is no file ${path}.`);
    readJson(file);
    return { type, path: file };
  });
}

/**
 * Prepare the files of an export.
 *
 * @param files What the operator typed, from their folder.
 * @returns Them, with their full paths, in folders that exist.
 * @throws {CommandError} If one of them exists already, or comes twice.
 */
export function filesToWrite(files: readonly ContentFile[]): ContentFile[] {
  const found = files.map(({ type, path }) => ({ type, path: fileOf(path), typed: path }));
  for (const { path, typed } of found) {
    if (existsSync(path) || found.filter((one) => one.path === path).length > 1) {
      throw new CommandError(`${typed} exists already: give another name to each file.`);
    }
  }
  for (const { path } of found) mkdirSync(dirname(path), { recursive: true });
  return found.map(({ type, path }) => ({ type, path }));
}

/** @param path What the operator typed. @returns The file. @throws {CommandError} If it is not JSON. */
function fileOf(path: string): string {
  if (!path.endsWith(".json"))
    throw new CommandError(`Give the name of a .json file, not ${path}.`);
  return fullPath(path);
}

/** @param path What the operator typed. @returns The full path. */
export function fullPath(path: string): string {
  // The shell leaves "~" as it is between quotes.
  return resolve(path.replace(/^~(?=\/)/, homedir()));
}

/** @param file A file. @returns What it holds. @throws {CommandError} If it holds no JSON. */
function readJson(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    throw new CommandError(`${basename(file)} is not a valid JSON file.`);
  }
}

/**
 * @param file A file of content.
 * @returns The paths of its pictures that exist, from its folder. The store names the others.
 */
function picturesOf(file: string): string[] {
  const data = readJson(file) as { products?: unknown; pictures?: unknown } | null;
  const paths = [
    ...rowsOf(data?.products).flatMap(({ images }) => (Array.isArray(images) ? images : [])),
    ...rowsOf(data?.pictures).map((picture) => picture.file),
  ];
  const isInside = (path: unknown): path is string =>
    typeof path === "string" &&
    path !== "" &&
    !URL.canParse(path) &&
    !path.startsWith("/") &&
    !path.split("/").includes("..");
  return [...new Set(paths.filter(isInside).map((path) => normalize(path)))].filter((path) =>
    statSync(join(dirname(file), path), { throwIfNoEntry: false })?.isFile(),
  );
}

/** @param value What a file says, which nothing checked yet. @returns Its rows. */
function rowsOf(value: unknown): Record<string, unknown>[] {
  const rows = Array.isArray(value) ? (value as unknown[]) : [];
  return rows.filter((row): row is Record<string, unknown> => typeof row === "object" && !!row);
}
