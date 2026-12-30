import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, relative, sep } from "node:path";
import semver from "semver";
import { MARKER, unpack } from "./archive.ts";
import { CommandError } from "../errors.ts";
import {
  flagOf,
  folderOf,
  fullName,
  isModule,
  isOfficial,
  isPackageName,
  shortName,
} from "./package-names.ts";
import { workFolder } from "../store/paths.ts";
import { fits, type Found, type Manifest, manifestText, Registry } from "./registry.ts";
import type { Runner } from "../server/runner.ts";
import type { RegistryKey } from "./signature.ts";

const PARENTS = ["local/modules", "local/themes"] as const;
/** What a store has besides its applications, and what npm notes about it. */
const CODE = [...PARENTS, "package.json", "package-lock.json"] as const;
const LOCK = "package-lock.json";
/** Makes Git leave a folder out. npm never publishes a file of this name. */
const IGNORE = ".gitignore";
const IGNORE_TEXT = `# Installed by \`./moduler add\`, so Git leaves this folder out.
# Delete this file to keep it in the repository.
*
`;
/** How many questions npm answers at the same time. */
const AT_ONCE = 4;

/** What can be done with a theme or a module. */
export type PackageAction = "install" | "update" | "remove";

/** One theme or module to change. */
export interface PackageTask {
  action: PackageAction;
  /** Its name, or for an installation the archive that holds it. */
  source: string | Uint8Array;
  /** For a removal: whether its data goes too. */
  withData?: boolean;
}

/** A theme or a module that is in the store. */
interface PackageState {
  name: string;
  version: string;
  folder: string;
  /**
   * `installed` came from npm, and `archive` from a file, which only another file updates. `own` is
   * a folder of the store itself, which no command touches.
   */
  state: "installed" | "archive" | "own";
}

/** A theme or a module that a store has or could have. */
export interface CatalogEntry extends Found {
  folder: string;
  /** Null when the store does not have it. */
  version: string | null;
  /** The last version that goes with the store; null when there is none. */
  latest: string | null;
  /** A later one, which waits for an update of the store; null when there is none. */
  next: string | null;
  state: PackageState["state"] | "available";
}

/** A theme or a module that goes. */
export interface Removal {
  folder: string;
  /** Whether what it wrote in the database stays, for the day it comes back. */
  keepsData: boolean;
}

/** A change that is downloaded and checked, and that the store does not have yet. */
interface PackageChange {
  /** The folders that change. Those that are already right are not there. */
  folders: string[];
  /** Among them, those that go. */
  removed: Removal[];
  /** Put it in the store: all of it, or nothing. */
  apply: () => Promise<void>;
  /** Delete the downloads. */
  dispose: () => void;
}

/** One folder of a change. */
interface Step {
  folder: string;
  /** The new files; null to delete the folder. */
  fresh: string | null;
  said: string;
}

/** The themes and the modules of a store: the folders of `local/themes/` and `local/modules/`. */
export class Packages {
  readonly #registry: Registry;

  readonly #root: string;
  readonly #runner: Runner;
  readonly #log: (line: string) => void;

  /**
   * @param root The folder of the store.
   * @param runner Runs npm, Git and tar.
   * @param log Tells the operator what happens.
   * @param keys Reads the keys of npm. With it, a package that npm did not sign is refused.
   */
  constructor(
    root: string,
    runner: Runner,
    log: (line: string) => void,
    keys?: () => Promise<RegistryKey[]>,
  ) {
    this.#root = root;
    this.#runner = runner;
    this.#log = log;
    this.#registry = new Registry(runner, keys);
  }

  /** @returns Whether the store has a theme. It cannot be built without one. */
  hasTheme(): boolean {
    return foldersOf(this.#root).some((folder) => !isModule(folder));
  }

  /** @param folder A theme or a module. @returns Whether Git leaves it out. */
  isIgnored(folder: string): boolean {
    return existsSync(join(this.#root, folder, IGNORE));
  }

  /** @returns Every theme and module of the store, in alphabetical order. */
  list(): PackageState[] {
    return foldersOf(this.#root).map((folder) => {
      const { name = folder, version = "" } = manifestOf(join(this.#root, folder));
      const isInPlace = isPackageName(name) && folderOf(name) === folder;
      const isFromArchive = existsSync(join(this.#root, folder, MARKER));
      const origin = isOfficial(name) ? "installed" : isFromArchive ? "archive" : "own";
      return { name, version, folder, state: isInPlace ? origin : "own" };
    });
  }

  /**
   * Search npm for the official themes and modules, with their last versions.
   *
   * @returns Those of the store, and those that it could have.
   * @throws {CommandError} If npm does not answer.
   */
  async search(): Promise<CatalogEntry[]> {
    const waiting = await this.#registry.search();
    const installed = this.#installed();
    const known: CatalogEntry[] = [];
    const work = async () => {
      for (let one = waiting.shift(); one; one = waiting.shift()) {
        const versions = await this.#registry.versions(one.name, installed);
        const folder = folderOf(one.name);
        known.push({ ...one, ...versions, folder, version: null, state: "available" });
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, work));
    return this.catalog(known);
  }

  /**
   * Look at the folders again, without asking npm.
   *
   * @param known What {@link search} found.
   * @returns The same, with the versions that the store has now, in alphabetical order.
   */
  catalog(known: readonly CatalogEntry[]): CatalogEntry[] {
    const nothing = { description: "", latest: null, next: null };
    const mine = new Map(
      this.list().map((one): [string, CatalogEntry] => [one.name, { ...nothing, ...one }]),
    );
    for (const one of known.filter(({ name }) => isOfficial(name))) {
      const { description, latest, next } = one;
      const here = mine.get(one.name);
      if (here) mine.set(one.name, { ...here, description, latest, next });
      else mine.set(one.name, { ...one, version: null, state: "available" });
    }
    return [...mine.values()].sort((a, b) => a.folder.localeCompare(b.folder));
  }

  /** @returns What changes with any file of the themes and the modules. */
  fingerprint(): string {
    const hash = createHash("sha256");
    for (const folder of foldersOf(this.#root)) {
      hash.update(`${folder}\0${integrityOf(join(this.#root, folder))}`);
    }
    return hash.digest("hex").slice(0, 12);
  }

  /**
   * Install, update and remove themes and modules.
   *
   * @param tasks What to do.
   * @param isLenient Whether one that the store changed is left as it is, instead of stopping all.
   * @returns Whether the store changed.
   * @throws {CommandError} If one of them cannot change; then none did.
   */
  async change(tasks: readonly PackageTask[], isLenient = false): Promise<boolean> {
    const change = await this.prepare(tasks, isLenient);
    try {
      if (change.folders.length > 0) await change.apply();
      return change.folders.length > 0;
    } finally {
      change.dispose();
    }
  }

  /**
   * Check and download a change, without touching the store.
   *
   * @param tasks What to do.
   * @param isLenient Whether one that the store changed is left as it is, instead of stopping all.
   * @returns The change.
   * @throws {CommandError} If one of them cannot change.
   */
  async prepare(tasks: readonly PackageTask[], isLenient = false): Promise<PackageChange> {
    const work = workFolder(this.#root, "package");
    const steps = new Map<string, Step>();
    const removed = new Map<string, Removal>();
    try {
      for (const task of tasks) {
        const step = await this.#stepOf(task, mkdtempSync(join(work, "one-")), isLenient);
        if (!step) continue;
        steps.set(step.folder, step);
        if (task.action !== "remove") continue;
        removed.set(step.folder, { folder: step.folder, keepsData: !task.withData });
      }
    } catch (error) {
      rmSync(work, { recursive: true, force: true });
      throw error;
    }
    return {
      folders: [...steps.keys()],
      removed: [...removed.values()],
      apply: () => this.#apply([...steps.values()], work),
      dispose: () => rmSync(work, { recursive: true, force: true }),
    };
  }

  /** @returns The folders of `local/modules/` and `local/themes/` that are not as in the commit of the store. */
  async changedHere(): Promise<string[]> {
    const command = ["git", "status", "--porcelain", "--ignored", "--", ...PARENTS] as const;
    const text = await this.#runner.run(command, { capture: true });
    const folders = [...text.matchAll(/local\/(?:modules|themes)\/[^/"\s]+/g)].map(
      ([folder]) => folder,
    );
    return [...new Set(folders)].filter((folder) => !folder.endsWith("/.gitkeep")).sort();
  }

  /** @param folder Where to copy the themes, the modules and their list. */
  save(folder: string): void {
    for (const path of CODE) copy(join(this.#root, path), join(folder, path));
  }

  /** @param folder A copy of {@link save}. Put it back as it was. */
  restore(folder: string): void {
    for (const path of CODE) {
      rmSync(join(this.#root, path), { recursive: true, force: true });
      copy(join(folder, path), join(this.#root, path));
    }
  }

  /** @param folders Themes and modules to delete, before another commit writes its own. */
  clear(folders: readonly string[]): void {
    for (const folder of folders) {
      rmSync(join(this.#root, folder), { recursive: true, force: true });
    }
  }

  /** @param copyFolder A copy of a store. @returns The themes and the modules that only it has. */
  missingFrom(copyFolder: string): string[] {
    return foldersOf(copyFolder).filter((folder) => !existsSync(join(this.#root, folder)));
  }

  /**
   * Put back themes and modules from a copy, unless the store has them already in the same
   * version or a later one. Those that do not go with the store any more are updated.
   *
   * @param copyFolder A copy of a store, such as one of {@link save}.
   * @param folders The folders to put back.
   * @throws {CommandError} If one of them has no version for this store.
   */
  async bringBack(copyFolder: string, folders: readonly string[]): Promise<void> {
    for (const folder of folders) {
      const [from, to] = [join(copyFolder, folder), join(this.#root, folder)];
      if (!existsSync(from)) continue;
      if (existsSync(to) && !isNewer(manifestOf(from).version, manifestOf(to).version)) continue;
      rmSync(to, { recursive: true, force: true });
      copy(from, to);
      this.#log(`Keeping ${folder} ${manifestOf(to).version ?? ""}`.trimEnd());
    }
    const installed = this.#installed();
    const tooOld = this.list().filter(
      ({ folder, state }) =>
        state !== "own" &&
        folders.includes(folder) &&
        !fits(peersOf(manifestOf(join(this.#root, folder))), installed),
    );
    const stuck = tooOld.find(({ state }) => state === "archive");
    if (stuck) {
      throw new CommandError(
        `${stuck.folder} came from an archive and does not go with this version of the store. Remove it and keep its data, update the store, then add its new version.`,
      );
    }
    if (tooOld.length === 0) return this.#lock();
    await this.change(tooOld.map(({ name }) => ({ action: "update", source: name })));
  }

  /** @returns The step of one package; null when there is nothing to do. */
  async #stepOf(
    { action, source }: PackageTask,
    work: string,
    isLenient: boolean,
  ): Promise<Step | null> {
    if (typeof source !== "string") return this.#toUnpack(source, work);
    const name = fullName(source);
    if (action === "install") return this.#toInstall(name, work);
    return this.#toReplace(action, name, work, isLenient);
  }

  /** @returns The step that installs the package of an archive, or a later version of it. */
  async #toUnpack(archive: Uint8Array, work: string): Promise<Step> {
    const { name, version, manifest, files } = unpack(archive);
    const folder = folderOf(name);
    // Without an answer of npm, nothing is installed: the name could be the one of another.
    if ((await this.#registry.search()).some((one) => folderOf(one.name) === folder)) {
      throw new CommandError(
        `Moduler has a ${shortName(name)}: the author must take another name.`,
      );
    }
    const found = this.list().find((one) => one.folder === folder);
    if (found && (found.state !== "archive" || found.name !== name)) {
      throw new CommandError(`The store has another ${folder}, ${found.name}: remove it first.`);
    }
    if (found && !isNewer(version, found.version)) {
      throw new CommandError(`The store has ${name} ${found.version}: give a later version.`);
    }
    if (found && this.#isArchiveChanged(folder)) throw new CommandError(changedMessage(folder));
    if (!fits(peersOf(manifest), this.#installed())) {
      throw new CommandError(`${name} ${version} needs another version of the store.`);
    }
    const fresh = join(work, "new");
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(join(fresh, path, ".."), { recursive: true });
      writeFileSync(join(fresh, path), content);
    }
    writeFileSync(join(fresh, "package.json"), manifestText(manifest));
    writeFileSync(join(fresh, MARKER), `${JSON.stringify({ integrity: integrityOf(fresh) })}\n`);
    if (!found) writeFileSync(join(fresh, IGNORE), IGNORE_TEXT);
    else copy(join(this.#root, folder, IGNORE), join(fresh, IGNORE));
    return { folder, fresh, said: `${name} ${version} is in ${folder}` };
  }

  /** @returns Whether the folder of an archive is not as it came. */
  #isArchiveChanged(folder: string): boolean {
    const place = join(this.#root, folder);
    const { integrity } = JSON.parse(readFileSync(join(place, MARKER), "utf8")) as {
      integrity?: string;
    };
    return integrity !== integrityOf(place);
  }

  /** @returns The step that installs a package. */
  async #toInstall(name: string, work: string): Promise<Step> {
    if (!isOfficial(name)) {
      throw new CommandError(
        `Only npm packages of Moduler have a name here: give the .zip of ${name}.`,
      );
    }
    const folder = folderOf(name);
    if (existsSync(join(this.#root, folder))) {
      const command = `./moduler update ${flagOf(name)}`;
      throw new CommandError(`The store has ${folder} already. To update it: ${command}`);
    }
    const latest = await this.#latest(name);
    const fresh = await this.#registry.download(name, latest, work);
    writeFileSync(join(fresh, IGNORE), IGNORE_TEXT);
    return { folder, fresh, said: `${name} ${latest} is in ${folder}` };
  }

  /** @returns The step that updates or removes a package; null when there is nothing to do. */
  async #toReplace(
    action: "update" | "remove",
    asked: string,
    work: string,
    isLenient: boolean,
  ): Promise<Step | null> {
    const folder = folderOf(asked);
    const found = this.list().find((one) => one.folder === folder);
    if (!found) {
      const command = `./moduler add ${flagOf(asked)}`;
      throw new CommandError(`The store has no ${folder}. To install it: ${command}`);
    }
    if (found.state === "own") {
      throw new CommandError(`${folder} belongs to this store: only you change or delete it.`);
    }
    const { name, version, state } = found;
    if (state === "archive") {
      if (action === "update") {
        const command = `./moduler add --${isModule(folder) ? "module" : "theme"} <file.zip>`;
        throw new CommandError(`${folder} came from an archive. Add its new version: ${command}`);
      }
      if (this.#isArchiveChanged(folder)) throw new CommandError(changedMessage(folder));
      return { folder, fresh: null, said: `${folder} is removed` };
    }
    const latest = action === "update" ? await this.#latest(name) : null;
    if (latest && !isNewer(latest, version)) {
      this.#log(`${name} ${version} is the last version for this store`);
      return null;
    }
    if (await this.#isChanged(name, version, folder, work)) {
      if (!isLenient) throw new CommandError(changedMessage(folder));
      this.#log(`${folder} was changed in this store: it is left as it is`);
      return null;
    }
    if (!latest) return { folder, fresh: null, said: `${folder} is removed` };
    const target = join(work, "latest");
    mkdirSync(target);
    const fresh = await this.#registry.download(name, latest, target);
    // The store may keep this one in its repository.
    copy(join(this.#root, folder, IGNORE), join(fresh, IGNORE));
    return { folder, fresh, said: `${name} ${latest} is in ${folder}` };
  }

  /** @returns The last version of a package that goes with this store. */
  async #latest(name: string): Promise<string> {
    const { latest, next } = await this.#registry.versions(name, this.#installed());
    if (!latest) {
      throw new CommandError(`Every version of ${name} needs a later store: update it first.`);
    }
    if (next) this.#log(`${name} ${next} needs a later store: update the store to have it`);
    return latest;
  }

  /** @returns Whether a folder is not what npm has for its version. */
  async #isChanged(name: string, version: string, folder: string, work: string): Promise<boolean> {
    const place = join(work, "original");
    mkdirSync(place);
    const original = await this.#registry.download(name, version, place).catch((error: unknown) => {
      const about = `npm did not give ${name} ${version}, which tells whether this store changed it`;
      throw new CommandError(`${about}: ${(error as Error).message}`, { cause: error });
    });
    return integrityOf(original) !== integrityOf(join(this.#root, folder));
  }

  /** Put the new folders in place of the old ones, and all the old ones back if npm refuses. */
  async #apply(steps: readonly Step[], work: string): Promise<void> {
    const old = mkdtempSync(join(work, "old-"));
    const lock = join(this.#root, LOCK);
    copy(lock, join(old, LOCK));
    const moved: string[] = [];
    try {
      for (const { folder, fresh } of steps) {
        const [target, kept] = [join(this.#root, folder), join(old, folder)];
        mkdirSync(join(kept, ".."), { recursive: true });
        mkdirSync(join(target, ".."), { recursive: true });
        if (existsSync(target)) renameSync(target, kept);
        moved.push(folder);
        if (fresh) renameSync(fresh, target);
      }
      await this.#lock();
    } catch (error) {
      for (const folder of moved) {
        const [target, kept] = [join(this.#root, folder), join(old, folder)];
        rmSync(target, { recursive: true, force: true });
        if (existsSync(kept)) renameSync(kept, target);
      }
      copy(join(old, LOCK), lock);
      const reason = error instanceof CommandError ? "npm refused this" : "A folder is in use";
      throw new CommandError(`${reason}: nothing was changed.`, { cause: error });
    }
    for (const { said } of steps) this.#log(said);
  }

  /** Name again to npm the folders that `package-lock.json` lacks, once Git put this file back. */
  async lockMissing(): Promise<void> {
    if (!existsSync(join(this.#root, LOCK))) return;
    const { packages = {} } = readLock(this.#root);
    if (foldersOf(this.#root).some((folder) => !(folder in packages))) await this.#lock();
  }

  /** Give the packages of the store to npm, which refuses those that do not go together. */
  async #lock(): Promise<void> {
    const options = ["--package-lock-only", "--ignore-scripts", "--no-audit", "--no-fund"];
    await this.#runner.run(["npm", "install", ...options], { capture: true });
  }

  /** @returns The version of each package of the store itself, by name. */
  #installed(): Map<string, string> {
    if (!existsSync(join(this.#root, LOCK))) return new Map();
    const { packages = {} } = readLock(this.#root);
    const start = "node_modules/";
    return new Map(
      Object.entries(packages).flatMap(([path, { version }]) => {
        const name = path.slice(start.length);
        const isOwn = path.startsWith(start) && !name.includes(start);
        return isOwn && version ? [[name, version] as const] : [];
      }),
    );
  }
}

/** @param root A store. @returns What its `package-lock.json` says. */
function readLock(root: string): { packages?: Record<string, { version?: string }> } {
  return JSON.parse(readFileSync(join(root, LOCK), "utf8")) as ReturnType<typeof readLock>;
}

/** @param folder A package. @returns What its `package.json` says; nothing when it has none. */
function manifestOf(folder: string): Manifest {
  const file = join(folder, "package.json");
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Manifest) : {};
}

/** @param manifest A package. @returns The packages that it expects in the store. */
const peersOf = ({ peerDependencies }: Manifest) =>
  peerDependencies as Record<string, string> | undefined;

/** @param folder A theme or a module that is not as it came. @returns Why nothing touches it. */
const changedMessage = (folder: string) =>
  `${folder} was changed in this store, and this would erase the changes. Keep them in a folder with another name, or delete the folder yourself.`;

/** @param root A store, or its copy. @returns The folders of its themes and modules. */
export function foldersOf(root: string): string[] {
  return PARENTS.flatMap((parent) => {
    if (!existsSync(join(root, parent))) return [];
    return readdirSync(join(root, parent))
      .map((name) => `${parent}/${name}`)
      .filter((folder) => existsSync(join(root, folder, "package.json")))
      .sort();
  });
}

/** @param from A file or a folder, which may not exist. @param to Where its copy goes. */
function copy(from: string, to: string): void {
  if (!existsSync(from)) return;
  // The packages that npm put there are not a part of it.
  cpSync(from, to, { recursive: true, filter: (path) => !path.endsWith("node_modules") });
}

/**
 * Compute what tells a folder from one that was changed.
 *
 * @param folder The folder of a theme or a module.
 * @returns The hash of its files. Git may write their line ends in another way on Windows.
 */
function integrityOf(folder: string): string {
  const files = readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)).split(sep).join("/"))
    .filter((path) => ![IGNORE, MARKER].includes(path) && !path.split("/").includes("node_modules"))
    .sort();
  const hash = createHash("sha256");
  for (const path of files) {
    const text =
      path === "package.json"
        ? manifestText(manifestOf(folder))
        : readFileSync(join(folder, path)).toString("latin1").replaceAll("\r\n", "\n");
    hash.update(`${path}\0${text.length}\0${text}`, "latin1");
  }
  return hash.digest("hex");
}

/** @returns Whether the first version is later. Without two versions, there is nothing to tell. */
const isNewer = (version?: string, other?: string): boolean =>
  Boolean(semver.valid(version) && semver.valid(other) && semver.gt(version!, other!));
