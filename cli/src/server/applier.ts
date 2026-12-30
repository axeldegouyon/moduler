import {
  chmodSync,
  closeSync,
  constants,
  fstatSync,
  lstatSync,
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
import { MAX_ARCHIVE_BYTES, unpack } from "../packages/archive.ts";
import { CommandError } from "../errors.ts";
import { isOfficial, isPackageName } from "../packages/package-names.ts";
import type { CatalogEntry, PackageAction, PackageTask } from "../packages/packages.ts";
import { stateFolder } from "../store/paths.ts";

/** Longest request that is read, in bytes. */
const MAX_REQUEST = 32_768;
const MAX_TASKS = 50;
const MAX_LINES = 50;
const BEAT_EVERY_MS = 10_000;
/** How long an archive waits for its request. */
const ARCHIVE_MS = 3_600_000;
const DAY_MS = 86_400_000;
/** How long after its time the night update can still start: later, customers are there. */
const NIGHT_MS = 2 * 3_600_000;
const ID = /^[\w-]{1,64}$/;
const ACTIONS: readonly unknown[] = ["install", "update", "remove"] satisfies PackageAction[];

/** A theme or a module to change: by its name, or as the archive of this id next to the request. */
interface AskedTask {
  action: PackageAction;
  name?: string;
  archive?: string;
  /** For a removal: whether its data goes too. */
  withData: boolean;
}

/** Something that the admin asks for. */
type ApplyRequest = { id: string } & (
  | { action: "change"; tasks: AskedTask[] }
  /** Look for new versions now. */
  | { action: "check" }
  /** Turn the automatic updates on or off. */
  | { action: "automatic"; isOn: boolean }
);

/** A change of the themes and the modules, and what became of it. */
interface ApplyJob {
  id: string;
  names: string[];
  /** Whether it was decided at night, without anybody. */
  isAutomatic: boolean;
  status: "running" | "done" | "failed";
  startedAt: string;
  finishedAt: string | null;
  /** What happened, the last line last. */
  lines: string[];
}

/** What the admin reads. */
export interface ApplyState {
  /** The last time a run was there. During a job, it comes back every ten seconds. */
  seenAt: string;
  /** The last time npm gave the versions; null before the first answer. */
  checkedAt: string | null;
  /** Whether new versions are installed every night. */
  isAutomatic: boolean;
  job: ApplyJob | null;
  /** The official themes and modules, and those of the store. */
  packages: CatalogEntry[];
}

interface Dependencies {
  /** Asks npm for the themes and the modules. */
  search: () => Promise<CatalogEntry[]>;
  /** Looks at the folders of the store again, without npm. */
  catalog: (known: readonly CatalogEntry[]) => CatalogEntry[];
  /** Changes the store, with one build for all the tasks. */
  change: (
    tasks: PackageTask[],
    options: { isLenient: boolean },
    log: (line: string) => void,
  ) => Promise<void>;
  /** @returns When the night check runs, such as `03:30`, in UTC. */
  nightAt: () => string;
  now?: () => Date;
}

/**
 * Prepare the two folders that the store and this program share. The store writes in the first one,
 * and only reads the other.
 *
 * @param root The folder of the store.
 * @returns The folders.
 */
export function applyFolders(root: string): { requests: string; state: string } {
  // Nobody else on this server goes through it, so that the folder of requests can be open.
  const parent = stateFolder(root);
  const [requests, state] = ["requests", "state"].map((name) => join(parent, "apply", name));
  mkdirSync(requests!, { recursive: true });
  mkdirSync(state!, { recursive: true });
  // The user of the container is not the one of the server.
  chmodSync(requests!, 0o777);
  return { requests: requests!, state: state! };
}

/**
 * Does what an owner chose in the admin: install, update and remove themes and modules. It also
 * looks for new versions every night. The admin leaves a request in a folder, which makes systemd
 * start `infra/server/apply.mjs`: it never controls Docker nor the server.
 */
export class Applier {
  readonly #folders: { requests: string; state: string };
  readonly #now: () => Date;
  readonly #state: ApplyState;
  readonly #deps: Dependencies;

  /** @param root The folder of the store. @param deps What it runs. */
  constructor(root: string, deps: Dependencies) {
    this.#deps = deps;
    this.#folders = applyFolders(root);
    this.#now = deps.now ?? (() => new Date());
    this.#state = this.#readState();
    const { job } = this.#state;
    if (job?.status === "running") {
      job.lines.push("It was stopped before the end. Run “./moduler deploy” on the server.");
      this.#finish(job, "failed");
    }
  }

  /** Do everything that the admin asked for, then what there is to do every night. */
  async run(): Promise<void> {
    this.#save();
    for (let request = this.#next(); request; request = this.#next()) {
      if (request.action === "check") await this.check();
      else if (request.action === "automatic") {
        this.#state.isAutomatic = request.isOn;
        this.#save();
      } else await this.#changeAsked(request.id, request.tasks);
    }
    this.#forgetArchives();
    await this.#workAtNight();
  }

  /** Ask npm for the last versions. Without an answer, the list of before stays. */
  async check(): Promise<void> {
    try {
      this.#state.packages = await this.#deps.search();
      this.#state.checkedAt = this.#now().toISOString();
    } catch (error) {
      console.error(`The list of modules was not read: ${(error as Error).message}`);
      this.#state.packages = this.#deps.catalog(this.#state.packages);
    }
    this.#save();
  }

  /** Say that this run is there, and what it did. */
  #save(): void {
    this.#state.seenAt = this.#now().toISOString();
    const file = join(this.#folders.state, "state.json");
    writeFileSync(`${file}.new`, JSON.stringify(this.#state));
    // Replaced at once, so that the store never reads half of it.
    renameSync(`${file}.new`, file);
  }

  /** @param id The request. @param asked What an owner wants. */
  async #changeAsked(id: string, asked: readonly AskedTask[]): Promise<void> {
    const names: string[] = [];
    const tasks = asked.map(({ action, name, archive, withData }): PackageTask => {
      if (!archive) {
        names.push(name!);
        return { action, source: name!, withData };
      }
      const file = join(this.#folders.requests, `${archive}.zip`);
      const source = readSafely(file, MAX_ARCHIVE_BYTES) ?? new Uint8Array();
      try {
        names.push(unpack(source).name);
      } catch {
        // The change says what is wrong with it.
        names.push("archive");
      }
      return { action, source };
    });
    await this.#change({ id, names, isAutomatic: false }, tasks);
  }

  /** Look for new versions once a night, and install them when the owner wants that. */
  async #workAtNight(): Promise<void> {
    const now = this.#now().getTime();
    const night = lastTime(this.#deps.nightAt(), now);
    const { checkedAt, isAutomatic } = this.#state;
    if (checkedAt && Date.parse(checkedAt) >= night) return;
    await this.check();
    // The first list of a store is no reason to change it, nor one that npm did not give.
    const isChecked = this.#state.checkedAt !== checkedAt;
    if (!checkedAt || !isChecked || !isAutomatic || now - night > NIGHT_MS) return;
    const names = this.#state.packages.filter(isSafeUpdate).map(({ name }) => name);
    if (names.length === 0) return;
    const tasks = names.map((source): PackageTask => ({ action: "update", source }));
    await this.#change({ id: `night-${now}`, names, isAutomatic: true }, tasks);
  }

  /** Change the store, and keep what happens for the admin. */
  async #change(
    about: Pick<ApplyJob, "id" | "names" | "isAutomatic">,
    tasks: PackageTask[],
  ): Promise<void> {
    const startedAt = this.#now().toISOString();
    const job: ApplyJob = {
      ...about,
      ...{ status: "running", startedAt, finishedAt: null, lines: [] },
    };
    this.#state.job = job;
    this.#save();
    const heart = setInterval(() => this.#save(), BEAT_EVERY_MS);
    const log = (line: string) => {
      console.log(line);
      job.lines = [...job.lines, line].slice(-MAX_LINES);
      this.#save();
    };
    let isDone = false;
    try {
      await this.#deps.change(tasks, { isLenient: about.isAutomatic }, log);
      isDone = true;
    } catch (error) {
      log(error instanceof CommandError ? error.message : "Something unexpected happened.");
      if (!(error instanceof CommandError)) console.error(error);
    } finally {
      clearInterval(heart);
    }
    this.#state.packages = this.#deps.catalog(this.#state.packages);
    this.#finish(job, isDone ? "done" : "failed");
  }

  /** @param job A job. @param status How it ended. */
  #finish(job: ApplyJob, status: "done" | "failed"): void {
    job.status = status;
    job.finishedAt = this.#now().toISOString();
    this.#save();
  }

  /** @returns What the last run left. */
  #readState(): ApplyState {
    const empty = { seenAt: "", checkedAt: null, isAutomatic: false, job: null, packages: [] };
    try {
      const file = join(this.#folders.state, "state.json");
      return { ...empty, ...(JSON.parse(readFileSync(file, "utf8")) as ApplyState) };
    } catch {
      return empty;
    }
  }

  /** @returns The oldest request that makes sense. It is deleted first, so that it runs once. */
  #next(): ApplyRequest | null {
    const { requests } = this.#folders;
    // The others are being written.
    for (const name of readdirSync(requests)
      .filter((one) => one.endsWith(".json"))
      .sort()) {
      const file = join(requests, name);
      const request = readRequest(file);
      // One that cannot be deleted would come back for ever: the command fails, and systemd gives up.
      rmSync(file, { force: true, recursive: true });
      if (request) return request;
      console.error("A request that makes no sense was ignored.");
    }
    return null;
  }

  /** Delete the archives, once no request is left: what they hold is in the store, or was refused. */
  #forgetArchives(): void {
    const { requests } = this.#folders;
    for (const name of readdirSync(requests).filter((one) => one.endsWith(".zip"))) {
      const file = join(requests, name);
      const age =
        this.#now().getTime() - (lstatSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0);
      // A new one may wait for its request, which comes right after it.
      if (age > ARCHIVE_MS) rmSync(file, { force: true, recursive: true });
    }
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
function readRequest(file: string): ApplyRequest | null {
  try {
    const text = readSafely(file, MAX_REQUEST)?.toString() ?? "null";
    const { id, action, isOn, tasks } = JSON.parse(text) as Record<string, unknown>;
    if (typeof id !== "string" || !ID.test(id)) return null;
    if (action === "check") return { id, action };
    if (action === "automatic") return typeof isOn === "boolean" ? { id, action, isOn } : null;
    if (action !== "change" || !Array.isArray(tasks)) return null;
    if (tasks.length === 0 || tasks.length > MAX_TASKS) return null;
    const known = tasks.map(readTask);
    return known.every((task) => task !== null) ? { id, action, tasks: known } : null;
  } catch {
    return null;
  }
}

/** @param task A part of a request. @returns It, or null when it is not one. */
function readTask(task: unknown): AskedTask | null {
  const { action, name, archive, withData } = task as Record<string, unknown>;
  if (!ACTIONS.includes(action)) return null;
  if (archive !== undefined) {
    const isOne = action === "install" && typeof archive === "string" && ID.test(archive);
    return isOne ? { action, archive, withData: false } : null;
  }
  const isKnown = action === "remove" ? isPackageName : isOfficial;
  if (typeof name !== "string" || !isKnown(name)) return null;
  return { action: action as PackageAction, name, withData: withData === true };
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
