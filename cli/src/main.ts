import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { Applier } from "./applier.ts";
import { MAX_ARCHIVE_BYTES, pack } from "./archive.ts";
import {
  type Backend,
  ContainerBackend,
  CONTENT_TYPES,
  filesToRead,
  filesToWrite,
  fullPath,
  LocalBackend,
} from "./backend.ts";
import { type CommandName, type Given, HelpRequest, readCommand } from "./commands.ts";
import { CommandError } from "./env-file.ts";
import { alone } from "./lock.ts";
import { variablesOf } from "./package-env.ts";
import { flagOf, folderOf, isModule, type PackageKind, packageOf } from "./package-names.ts";
import { type PackageAction, Packages, type PackageTask } from "./packages.ts";
import { ENV_FILE, stateFile } from "./paths.ts";
import { EnvironmentPrompter, type Prompter, TerminalPrompter } from "./prompter.ts";
import { ProcessRunner, type Runner } from "./runner.ts";
import { readKeys } from "./signature.ts";
import { Stack } from "./stack.ts";
import { completeEnv, forgetVariables, readEnv } from "./store-env.ts";
import { StoreSetup } from "./store-setup.ts";
import { Store } from "./store.ts";

const KINDS = ["module", "theme"] as const;

/** What a command works with. */
interface Context {
  root: string;
  given: Given;
  runner: Runner;
  prompter: Prompter;
  packages: Packages;
  store: Store;
  /** Whether the applications run in this folder, on the computer of a developer. */
  isDeveloper: boolean;
  log: (line: string) => void;
}

/** @param kind A flag. @param text What follows it. @returns The name, or what the file holds. */
function sourceOf(kind: PackageKind, text: string): PackageTask["source"] {
  if (!text.endsWith(".zip")) return packageOf(kind, text);
  const file = fullPath(text);
  const size = statSync(file, { throwIfNoEntry: false })?.size;
  if (size === undefined) throw new CommandError(`There is no file ${text}.`);
  if (size > MAX_ARCHIVE_BYTES) throw new CommandError(`${text} is too large for a package.`);
  return readFileSync(file);
}

/** @returns What to do with the modules and the themes that the operator named. */
function tasksOf({ all }: Given, action: PackageAction, withData = false): PackageTask[] {
  return KINDS.flatMap((kind) =>
    all(kind).map((text) => ({
      action,
      source: action === "install" ? sourceOf(kind, text) : packageOf(kind, text),
      withData,
    })),
  );
}

/** @returns Whether the store of this folder runs, or ran, in the containers of this server. */
const isServer = async ({ isDeveloper, store }: Context): Promise<boolean> =>
  !isDeveloper && (await store.isDeployed());

/** @returns The backend of the store. @throws {CommandError} If there is no store here. */
async function backendOf(context: Context): Promise<Backend> {
  const { root, runner, isDeveloper } = context;
  if (isDeveloper) return new LocalBackend(runner);
  if (await isServer(context)) {
    return new ContainerBackend(root, runner, new Stack(readEnv(root)!, runner));
  }
  throw new CommandError("There is no store here yet: ./moduler deploy.");
}

/**
 * Install, update or remove themes and modules: in the folders of a developer, or in the store that
 * runs on this server.
 */
async function changePackages(context: Context, tasks: readonly PackageTask[]): Promise<void> {
  const { root, packages, runner, store, isDeveloper, log } = context;
  if (await isServer(context)) return store.change(tasks);
  const change = await packages.prepare(tasks);
  try {
    if (change.folders.length === 0) return;
    const { withData } = change;
    const variables = withData.flatMap((folder) => [...variablesOf(root, folder).keys()]);
    // Their own scripts delete the data, so they go before them.
    if (withData.length > 0 && isDeveloper) {
      await new LocalBackend(runner).run({ action: "remove-data", folders: withData });
    }
    await change.apply();
    forgetVariables(root, variables);
  } finally {
    change.dispose();
  }
  if (isDeveloper) await runner.run(["npm", "install", "--no-audit", "--no-fund"]);
  const added = completeEnv(root);
  if (added.length > 0) {
    log(`Added to ${ENV_FILE}: ${added.join(", ")}. Fill in those that are empty.`);
  }
  log(isDeveloper ? 'Start "npm run dev" again.' : 'Run "./moduler deploy" to use it.');
}

/** @returns Whether the data of the packages to remove goes too. */
async function askData({ given, prompter }: Context): Promise<boolean> {
  if (given.has("delete-data")) return true;
  const answer = await prompter.choice({
    name: "MODULER_DELETE_DATA",
    label: "Delete their data too: accounts, keys, variables, and the texts of a theme?",
    options: { keep: "No: keep it, for the day they come back", delete: "Yes: delete it" },
    current: "keep",
  });
  return answer === "delete";
}

/** Do what "remove" names: the content first, then the packages, which need a build. */
async function remove(context: Context): Promise<void> {
  const { given } = context;
  const content = {
    products: given.all("product"),
    pages: given.all("page"),
    categories: given.all("category"),
    accounts: given.all("account"),
  };
  const isErased = given.has("privacy");
  if (isErased && content.accounts.length === 0) {
    throw new CommandError("--privacy goes with --account.");
  }
  const hasPackages = KINDS.some((kind) => given.all(kind).length > 0);
  const hasContent = Object.values(content).some((names) => names.length > 0);
  if (!hasPackages && !hasContent) throw nothingNamed(given);
  // Both are read before anything goes.
  const tasks = hasPackages ? tasksOf(given, "remove", await askData(context)) : [];
  if (hasContent) await (await backendOf(context)).run({ action: "remove", ...content, isErased });
  if (hasPackages) await changePackages(context, tasks);
}

/** Do what "update" names, with one build. */
async function update(context: Context): Promise<void> {
  const { given, packages, store, isDeveloper } = context;
  const isAll = given.has("all");
  const isStore = isAll || given.has("store");
  const [commit] = given.arguments;
  if (commit !== undefined && !isStore) throw new CommandError("A commit goes with --store.");
  const tasks = isAll
    ? packages
        .list()
        .filter(({ state }) => state === "installed")
        .map(({ name }): PackageTask => ({ action: "update", source: name }))
    : tasksOf(given, "update");
  if (!isStore && tasks.length === 0) throw nothingNamed(given);
  if (!isStore) await changePackages(context, tasks);
  else if (isDeveloper) {
    throw new CommandError(
      'On this computer, take the last version of the store with "git pull" and "npm install".',
    );
  } else await store.update(commit, tasks, isAll);
}

/** Use what is named, or stop using it. */
async function turn(context: Context, isOn: boolean): Promise<void> {
  const { given } = context;
  const [theme, ...others] = isOn ? given.all("theme") : [];
  if (others.length > 0) throw new CommandError("A store shows one theme: name only one.");
  const names = {
    modules: given.all("module").map((name) => folderOf(packageOf("module", name))),
    products: given.all("product"),
    pages: given.all("page"),
    features: given.all("feature"),
  };
  if (!theme && Object.values(names).every((list) => list.length === 0)) throw nothingNamed(given);
  const shown = theme && folderOf(packageOf("theme", theme)).split("/").at(-1);
  const command = { action: "turn" as const, isOn, ...names, ...(shown && { theme: shown }) };
  await (await backendOf(context)).run(command);
}

/** Show what is asked for: the packages are in the folders, the rest is in the store. */
async function list(context: Context): Promise<void> {
  const { given, packages, log } = context;
  const types = ["product", "category", "page", "account", "feature"].filter(given.has);
  const kinds = KINDS.filter(given.has);
  if (types.length + kinds.length === 0) throw nothingNamed(given);
  for (const kind of kinds) {
    const rows = packages
      .list()
      .filter(({ folder }) => isModule(folder) === (kind === "module"))
      .map(({ folder, version, state }) => {
        // A copy of a theme of npm keeps its `.gitignore`, and Git would lose the work.
        const isLost = state === "own" && packages.isIgnored(folder);
        const own = isLost
          ? "of this store, but Git ignores it: delete its .gitignore"
          : "of this store";
        const note = { own, archive: "from a file", installed: "" }[state];
        const name = folder.split("/").at(-1)!;
        return [name.padEnd(28), version.padEnd(10), note].join(" ").trimEnd();
      });
    if (kinds.length + types.length > 1) log(`${kind}:`);
    log(rows.join("\n") || `Nothing yet: ./moduler add --${kind} …`);
  }
  if (types.length > 0) await (await backendOf(context)).run({ action: "list", types });
}

/** Move content between the store and files. */
async function transfer(context: Context, action: "import" | "export"): Promise<void> {
  const { given, log } = context;
  const named = CONTENT_TYPES.flatMap((type) => given.all(type).map((path) => ({ type, path })));
  if (named.length === 0) throw nothingNamed(given);
  // The files are checked before the backend starts, which takes a while.
  const files = action === "import" ? filesToRead(named) : filesToWrite(named);
  await (await backendOf(context))[action](files);
  if (action === "import") return;
  for (const { type, path } of named) {
    const warning =
      type === "account" ? ": it holds personal data, so keep it in a safe place" : "";
    log(`${path} is written${warning}`);
  }
}

/** Check a theme or a module, and write its archive. */
function writeArchive({ given, log }: Context): void {
  const [folder, path] = given.arguments;
  if (!folder) throw new CommandError("Give the folder of a module or of a theme.");
  const { name, file, content } = pack(fullPath(folder));
  const target = path ?? file;
  if (!target.endsWith(".zip")) throw new CommandError("Give the name of a .zip file.");
  if (existsSync(fullPath(target))) {
    throw new CommandError(`${target} exists already: give another name, or delete it first.`);
  }
  writeFileSync(fullPath(target), content);
  const [flag] = flagOf(name).split(" ");
  log(`${target} is written. In another store: ./moduler add ${flag} ${target}`);
}

/** @returns What does the requests of the admin. */
function applierOf({ root, given, runner }: Context): Applier {
  const keys = given.has("allow-unsigned") ? undefined : readKeys;
  const packagesWith = (log: (line: string) => void) => new Packages(root, runner, log, keys);
  const silent = packagesWith(() => undefined);
  return new Applier(root, {
    search: () => silent.search(),
    catalog: (known) => silent.catalog(known),
    change: (tasks, options, log) =>
      new Store(root, runner, new EnvironmentPrompter({}), log).change(tasks, {
        ...{ packages: packagesWith(log), ...options },
      }),
    nightAt: () => hourAfter(readEnv(root)?.get("BACKUP_AT") || "02:30"),
  });
}

/** @param time A time such as `02:30`, at which the backup starts. @returns An hour later. */
function hourAfter(time: string): string {
  const [hours, minutes] = time.split(":");
  return `${(Number(hours) + 1) % 24}:${minutes}`;
}

/** Another version of the store takes other versions of the modules: tell the admin, if it asks. */
async function refreshCatalog(context: Context): Promise<void> {
  if (existsSync(stateFile(context.root))) await applierOf(context).check();
}

/** @returns The refusal of a command that has nothing to do. */
function nothingNamed({ command }: Given): CommandError {
  return new CommandError(`Say what to ${command}: ./moduler ${command} --help`);
}

/** What each command does. */
const ACTIONS: Readonly<Record<CommandName, (context: Context) => Promise<void> | void>> = {
  async setup(context) {
    const { root, given, prompter, isDeveloper } = context;
    if (given.has("server")) {
      throw new CommandError("--server goes alone, on a server with Debian or Ubuntu.");
    }
    if (!given.has("store")) throw nothingNamed(given);
    const variables = prompter.isInteractive ? {} : process.env;
    await new StoreSetup({ ...context, root, isDeveloper, variables }).run();
  },
  async deploy(context) {
    await context.store.deploy();
    await refreshCatalog(context);
  },
  async update(context) {
    await update(context);
    if (await isServer(context)) await refreshCatalog(context);
  },
  async add(context) {
    const tasks = tasksOf(context.given, "install");
    if (tasks.length === 0) throw nothingNamed(context.given);
    await changePackages(context, tasks);
  },
  remove,
  activate: (context) => turn(context, true),
  deactivate: (context) => turn(context, false),
  list,
  import: (context) => transfer(context, "import"),
  export: (context) => transfer(context, "export"),
  async backup({ store, given }) {
    if (given.has("external")) await store.backupOutside();
    else await store.backup(given.arguments[0]);
  },
  async restore({ store, given }) {
    if (given.has("external")) await store.restoreOutside();
    else await store.restore(given.arguments[0]);
  },
  pack: writeArchive,
  apply: (context) => applierOf(context).run(),
};

/** Run the command of the arguments. */
async function main(): Promise<void> {
  const given = readCommand(process.argv.slice(2));
  // The files that the operator names are in their folder, not in the one of the store.
  const root = resolve(import.meta.dirname, "../..");
  // Without a terminal, a question would wait for ever.
  const isSilent = given.has("no-questions") || !process.stdin.isTTY;
  const prompter = isSilent ? new EnvironmentPrompter(process.env) : new TerminalPrompter();
  const log = (line: string) => console.log(line);
  const runner = new ProcessRunner(root);
  const context: Context = {
    ...{ root, given, runner, prompter, log },
    packages: new Packages(root, runner, log),
    store: new Store(root, runner, prompter, log),
    isDeveloper: existsSync(resolve(root, "node_modules/core")),
  };
  const work = async () => ACTIONS[given.command](context);
  if (given.command === "pack") return work();
  // An owner who asks for a change in the admin does not have to ask again.
  await alone(root, work, given.command === "apply");
}

main().catch((error: unknown) => {
  if (error instanceof HelpRequest) return console.log(error.message);
  // A message is enough for what the operator can fix; the rest is a defect to report.
  console.error(error instanceof CommandError ? `\n${error.message}` : error);
  process.exitCode = 1;
});
