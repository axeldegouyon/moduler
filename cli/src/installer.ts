import {
  chmodSync,
  closeSync,
  constants,
  fstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import semver from "semver";
import { MAX_ARCHIVE_BYTES, unpack } from "./archive.ts";
import { CommandError } from "./env-file.ts";
import { isOfficial, isPackageName } from "./package-names.ts";
import type { CatalogEntry, PackageAction } from "./packages.ts";

/** Longest request that is read, in bytes. */
const MAX_REQUEST = 8192;
const MAX_NAMES = 50;
const MAX_LINES = 50;
const DAY_MS = 86_400_000;
/** How long after its time the night update can still start: later, customers are there. */
const NIGHT_MS = 2 * 3_600_000;
const ID = /^[\w-]{1,64}$/;
const ACTIONS: readonly unknown[] = ["install", "update", "remove"] satisfies PackageAction[];

/** Something that the admin asks for. */
export type InstallerRequest = { id: string } & (
  | {
      action: PackageAction;
      names: string[];
      /** Whether the data of what is removed goes too. */
      withData: boolean;
    }
  /** Install the archive that is next to the request, under its id. */
  | { action: "archive" }
  /** Look for new versions now. */
  | { action: "check" }
  /** Turn the automatic updates on or off. */
  | { action: "automatic"; isOn: boolean }
);

/** A change of the themes and the modules, and what became of it. */
export interface InstallJob {
  id: string;
  action: PackageAction;
  names: string[];
  /** Whether the service decided it, at night. */
  isAutomatic: boolean;
  status: "running" | "done" | "failed";
  startedAt: string;
  finishedAt: string | null;
  /** What happened, the last line last. */
  lines: string[];
}

/** What the admin reads. */
export interface InstallerState {
  /** The last time the service was there. */
  seenAt: string;
  /** The last time npm gave the versions; null before the first answer. */
  checkedAt: string | null;
  /** Whether new versions are installed every night. */
  isAutomatic: boolean;
  job: InstallJob | null;
  /** The official themes and modules, and those of the store. */
  packages: CatalogEntry[];
}

interface Dependencies {
  /** Asks npm for the themes and the modules. */
  search: () => Promise<CatalogEntry[]>;
  /** Looks at the folders of the store again, without npm. */
  catalog: (known: readonly CatalogEntry[]) => CatalogEntry[];
  /** Changes the store. */
  change: (
    job: Pick<InstallJob, "action" | "names" | "isAutomatic"> & {
      withData: boolean;
      /** What is installed instead of the names. */
      archive: Uint8Array | null;
    },
    log: (line: string) => void,
  ) => Promise<void>;
  /** @returns When the night check runs, such as `03:30`, in UTC. */
  nightAt: () => string;
  now?: () => Date;
}

/**
 * Prepare the two folders that the store and this service share. The store writes in the first
 * one, and only reads the other.
 *
 * @param root The folder of the store.
 * @returns The folders.
 */
export function installerFolders(root: string): { requests: string; state: string } {
  const parent = join(root, ".store");
  // Nobody else on this server goes through it, so that the folder of requests can be open.
  mkdirSync(parent, { recursive: true, mode: 0o700 });
  chmodSync(parent, 0o700);
  const [requests, state] = ["requests", "state"].map((name) => join(parent, "installer", name));
  mkdirSync(requests!, { recursive: true });
  mkdirSync(state!, { recursive: true });
  // The user of the container is not the one of the server.
  chmodSync(requests!, 0o777);
  return { requests: requests!, state: state! };
}

/**
 * Installs, updates and removes the official themes and modules that an owner chose in the admin,
 * and looks for new versions every night. It runs on the server, next to the store: the admin
 * leaves a request in a folder, and never controls Docker nor the server.
 */
export class Installer {
  readonly #folders: { requests: string; state: string };
  readonly #now: () => Date;
  readonly #state: InstallerState;
  /** When this run of the service asked npm. An update of the store starts another run, for which
   * the answer may be different. */
  #askedAt = 0;

  readonly #deps: Dependencies;

  /** @param root The folder of the store. @param deps What it runs. */
  constructor(root: string, deps: Dependencies) {
    this.#deps = deps;
    this.#folders = installerFolders(root);
    this.#now = deps.now ?? (() => new Date());
    this.#state = this.#readState();
    const { job } = this.#state;
    if (job?.status === "running") {
      job.lines.push(
        "The service was stopped before the end. Run “./moduler deploy” on the server.",
      );
      this.#finish(job, "failed");
    }
  }

  /** Say that the service is there. */
  beat(): void {
    this.#state.seenAt = this.#now().toISOString();
    const file = join(this.#folders.state, "state.json");
    writeFileSync(`${file}.new`, JSON.stringify(this.#state));
    // Replaced at once, so that the store never reads half of it.
    renameSync(`${file}.new`, file);
  }

  /** Do the next thing that the admin asked for, or what there is to do every night. */
  async work(): Promise<void> {
    const request = this.#next();
    if (!request) return this.#workAtNight();
    if (request.action === "check") return this.#check();
    if (request.action === "automatic") {
      this.#state.isAutomatic = request.isOn;
      return this.beat();
    }
    if (request.action === "archive") return this.#install(request.id);
    const { id, action, names, withData } = request;
    await this.#change({ id, action, names, isAutomatic: false }, { withData });
  }

  /** @param id The request of an archive. */
  async #install(id: string): Promise<void> {
    const file = join(this.#folders.requests, `${id}.zip`);
    const archive = readSafely(file, MAX_ARCHIVE_BYTES);
    rmSync(file, { force: true, recursive: true });
    let name = "archive";
    try {
      ({ name } = unpack(archive ?? new Uint8Array()));
    } catch {
      // The change says what is wrong with it.
    }
    const about = { id, action: "install" as const, names: [name], isAutomatic: false };
    await this.#change(about, { archive: archive ?? new Uint8Array() });
  }

  /** Look for new versions once a night, and install them when the owner wants that. */
  async #workAtNight(): Promise<void> {
    const now = this.#now().getTime();
    const night = lastTime(this.#deps.nightAt(), now);
    const { checkedAt, isAutomatic } = this.#state;
    const isDue = Math.max(this.#askedAt, Date.parse(checkedAt ?? "") || 0) < night;
    if (!isDue && this.#askedAt > 0) return;
    await this.#check();
    if (!isDue || !isAutomatic || now - night > NIGHT_MS) return;
    const names = this.#state.packages.filter(isSafeUpdate).map(({ name }) => name);
    if (names.length === 0) return;
    await this.#change({ id: `night-${now}`, action: "update", names, isAutomatic: true });
  }

  /**
   * Change the store, and keep what happened for the admin.
   *
   * @param about What to change.
   * @param options Whether the data goes too, and what is installed instead of the names.
   */
  async #change(
    about: Pick<InstallJob, "id" | "action" | "names" | "isAutomatic">,
    options: { withData?: boolean; archive?: Uint8Array } = {},
  ): Promise<void> {
    const startedAt = this.#now().toISOString();
    const job: InstallJob = {
      ...about,
      ...{ status: "running", startedAt, finishedAt: null, lines: [] },
    };
    this.#state.job = job;
    this.beat();
    const log = (line: string) => {
      console.log(line);
      job.lines = [...job.lines, line].slice(-MAX_LINES);
      this.beat();
    };
    let isDone = false;
    try {
      const { withData = false, archive = null } = options;
      await this.#deps.change({ ...about, withData, archive }, log);
      isDone = true;
    } catch (error) {
      log(error instanceof CommandError ? error.message : "Something unexpected happened.");
      if (!(error instanceof CommandError)) console.error(error);
    }
    this.#state.packages = this.#deps.catalog(this.#state.packages);
    this.#finish(job, isDone ? "done" : "failed");
  }

  /** @param job A job. @param status How it ended. */
  #finish(job: InstallJob, status: "done" | "failed"): void {
    job.status = status;
    job.finishedAt = this.#now().toISOString();
    this.beat();
  }

  /** Ask npm for the last versions. Without an answer, the list of before stays. */
  async #check(): Promise<void> {
    // Also without an answer: the next question is for the next night, or for the admin.
    this.#askedAt = this.#now().getTime();
    try {
      this.#state.packages = await this.#deps.search();
      this.#state.checkedAt = this.#now().toISOString();
    } catch (error) {
      console.error(`The list of modules was not read: ${(error as Error).message}`);
      this.#state.packages = this.#deps.catalog(this.#state.packages);
    }
    this.beat();
  }

  /** @returns What the last run of the service left. */
  #readState(): InstallerState {
    const empty = { seenAt: "", checkedAt: null, isAutomatic: false, job: null, packages: [] };
    try {
      const file = join(this.#folders.state, "state.json");
      return { ...empty, ...(JSON.parse(readFileSync(file, "utf8")) as InstallerState) };
    } catch {
      return empty;
    }
  }

  /** @returns The oldest request that makes sense. It is deleted first, so that it runs once. */
  #next(): InstallerRequest | null {
    const { requests } = this.#folders;
    for (const name of readdirSync(requests).sort()) {
      // Being written.
      if (!name.endsWith(".json")) continue;
      const file = join(requests, name);
      const request = readRequest(file);
      try {
        rmSync(file, { force: true, recursive: true });
      } catch {
        // It would come back for ever.
        continue;
      }
      if (request) return request;
      console.error("A request that makes no sense was ignored.");
    }
    return null;
  }
}

/** @param time A time of the day in UTC. @param now Now. @returns The last moment it was. */
function lastTime(time: string, now: number): number {
  const [hours, minutes] = time.split(":").map(Number) as [number, number];
  const today = new Date(now).setUTCHours(hours, minutes, 0, 0);
  return today <= now ? today : today - DAY_MS;
}

/** @returns Whether a package has a new version that changes nothing for the store. */
const isSafeUpdate = ({ state, version, latest }: CatalogEntry): boolean =>
  state === "installed" &&
  Boolean(version && latest) &&
  semver.gt(latest!, version!) &&
  // A major version waits for the owner.
  semver.satisfies(latest!, `^${version}`);

/**
 * Read a request. The store writes it, and somebody who broke into the store could write
 * anything: only the names of themes and modules and known actions pass, npm only gives those of
 * Moduler, and a link to another file is not followed.
 *
 * @param file The file.
 * @returns The request, or null when it is not one.
 */
function readRequest(file: string): InstallerRequest | null {
  try {
    const text = readSafely(file, MAX_REQUEST)?.toString() ?? "null";
    const request = JSON.parse(text) as Record<string, unknown>;
    const { id, action, names, isOn, withData } = request;
    if (typeof id !== "string" || !ID.test(id)) return null;
    if (action === "check" || action === "archive") return { id, action };
    if (action === "automatic") return typeof isOn === "boolean" ? { id, action, isOn } : null;
    if (!ACTIONS.includes(action) || !Array.isArray(names)) return null;
    if (names.length === 0 || names.length > MAX_NAMES) return null;
    const isKnown = action === "remove" ? isPackageName : isOfficial;
    if (!names.every((name) => typeof name === "string" && isKnown(name))) return null;
    return {
      ...{ id, action: action as PackageAction, names: names as string[] },
      withData: action === "remove" && withData === true,
    };
  } catch {
    return null;
  }
}

/**
 * Read a file that the store wrote.
 *
 * @param file The file.
 * @param most Its largest size.
 * @returns What it holds; null when it is missing, too large, or no file, such as a link.
 */
function readSafely(file: string, most: number): Buffer | null {
  let handle: number | undefined;
  try {
    handle = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const about = fstatSync(handle);
    return about.isFile() && about.size <= most ? readFileSync(handle) : null;
  } catch {
    return null;
  } finally {
    if (handle !== undefined) closeSync(handle);
  }
}
