import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import { MAX_ARCHIVE_BYTES, pack } from "./archive.ts";
import { backendHere, type RunScript } from "./backend.ts";
import { CommandError } from "./env-file.ts";
import { Installer } from "./installer.ts";
import { alone, isBusy } from "./lock.ts";
import { askModules } from "./module-question.ts";
import { variablesOf } from "./package-env.ts";
import { FIRST_THEME, folderOf, fullName, isModule, isPackageName } from "./package-names.ts";
import { type PackageAction, Packages, type PackageSource } from "./packages.ts";
import { EnvironmentPrompter, type Prompter, TerminalPrompter } from "./prompter.ts";
import { ProcessRunner, type Runner } from "./runner.ts";
import { forgetVariables, readEnv, setup } from "./setup.ts";
import { readKeys } from "./signature.ts";
import { FILE_KINDS, type FileKind, Stack } from "./stack.ts";
import { Store } from "./store.ts";
import { Transfer } from "./transfer.ts";

const USAGE = `Usage: ./moduler <command>, or node moduler <command> on Windows

  setup                    write .env, with random secrets, and choose the first modules
  deploy                   start the store, change its settings or create a new one
  update [commit]          move to the last version, and come back if it does not answer
  list                     show the themes and the modules, with their versions
  add <name> …             install themes or modules, such as module-payment-paypal, or the .zip
                           file of another author
  update <name> …          move them to their last version for this store
  remove <name> …          remove them, with or without their data
  on <name> …, off <name>  use a module, or stop using it and keep it with its account;
                           "on module-email-none" uses no module of this family
  pack <folder>            check a theme or a module, and write its .zip file for other stores
  import [kind] <file>     add what a .json file holds to the store, or update it. The kind is
                           product, page or customer; without it, everything
  export [kind] <file>     write what the store holds to a .json file, with the pictures next to it
  installer                do what the owners of the store choose in the admin, until stopped
  backup                   save .env and the data in .store/backups
  restore <name>           put back a folder of .store/backups, or "latest" for the nightly backup

  --delete-data            with remove: delete the data of the modules too, without a question
  --no-questions           take the answers from environment variables
  --allow-unsigned         let the installer take packages that npm did not sign, from a
                           registry of your own`;

/** The commands that change the themes and the modules. */
const CHANGES: Readonly<Record<string, PackageAction>> = {
  add: "install",
  update: "update",
  remove: "remove",
};
const LOOK_EVERY_MS = 2000;
const BEAT_EVERY_MS = 10_000;

/** What a command works with. */
interface Context {
  root: string;
  runner: Runner;
  prompter: Prompter;
  packages: Packages;
  store: Store;
  log: (line: string) => void;
}

/** @param root The folder of the store. @returns Whether its applications are installed here. */
const isDevelopment = (root: string) => existsSync(join(root, "node_modules/backend"));

/** Write `.env`, and give a new store its first theme. A developer also chooses its modules. */
async function runSetup({ root, prompter, packages, runner, log }: Context): Promise<void> {
  const { isNew, added } = setup(root);
  if (isNew) log("Created .env with random secrets.");
  else log(added.length > 0 ? `Added to .env: ${added.join(", ")}` : ".env is complete.");
  // The images that GitHub builds need a theme too.
  const theme = packages.hasTheme() ? [] : [FIRST_THEME];
  const isEmpty = packages.list().every(({ folder }) => !isModule(folder));
  // On a server, "moduler deploy" asks.
  const isAsked = isDevelopment(root) && isEmpty;
  const modules = isAsked ? await askModules(prompter, packages, log, true) : [];
  const names = [...theme, ...modules];
  if (names.length === 0) return;
  await packages.change("install", names);
  if (isDevelopment(root)) await installDependencies(runner);
  tellAdded(root, log);
}

/** Give `.env` what the packages of the store need, and name it. */
function tellAdded(root: string, log: (line: string) => void): void {
  const { added } = setup(root);
  if (added.length > 0) log(`Added to .env: ${added.join(", ")}. Fill in those that are empty.`);
}

/** Give the applications what the themes and the modules need. */
async function installDependencies(runner: Runner): Promise<void> {
  await runner.run(["npm", "install", "--no-audit", "--no-fund"]);
}

/** Ask which of the three deployments the operator wants, then run it. */
async function deploy(store: Store, prompter: Prompter): Promise<void> {
  const action = await prompter.choice({
    name: "MODULER_ACTION",
    label: "What do you want to do?",
    options: {
      deploy: "Deploy with the existing .env",
      configure: "Change the configuration, and keep the data",
      create: "Create a new store",
    },
    current: "deploy",
  });
  if (action === "create") return store.create();
  return action === "configure" ? store.configure() : store.deploy();
}

/** Show the themes and the modules of the store. */
function showPackages(packages: Packages): void {
  const list = packages.list();
  if (list.length === 0) console.log("Nothing is installed: ./moduler add module-…");
  for (const { folder, version, state } of list) {
    // A copy of a theme of npm keeps its `.gitignore`, and Git would lose the work.
    const isLost = state === "own" && packages.isIgnored(folder);
    const own = isLost
      ? "of this store, but Git ignores it: delete its .gitignore"
      : "of this store";
    const note = { own, archive: "from an archive", installed: "" }[state];
    console.log([folder.padEnd(36), version.padEnd(10), note].join(" ").trimEnd());
  }
}

/** @param text What the operator typed after "add". @returns The name, or what the file holds. */
function sourceOf(text: string): PackageSource {
  if (!text.endsWith(".zip")) return text;
  const file = resolve(text);
  const size = statSync(file, { throwIfNoEntry: false })?.size;
  if (size === undefined) throw new CommandError(`There is no file ${text}.`);
  if (size > MAX_ARCHIVE_BYTES) throw new CommandError(`${text} is too large for a package.`);
  return readFileSync(file);
}

/**
 * Install, update or remove themes and modules: in the folders of a developer, or in the store that
 * runs on this server.
 *
 * @param action What to do.
 * @param names The packages, or the files of archives to install.
 * @param context The store.
 * @param isDataDeleted Whether the data of what is removed goes too; asked when it is not given.
 */
async function changePackages(
  action: PackageAction,
  names: readonly string[],
  { root, prompter, packages, runner, store, log }: Context,
  isDataDeleted?: boolean,
): Promise<void> {
  const sources = action === "install" ? names.map(sourceOf) : names;
  const withData = action === "remove" && (isDataDeleted ?? (await askData(prompter)));
  if (await isServer(root, store)) return store.change(action, sources, { withData });
  const change = await packages.prepare(action, sources);
  try {
    if (change.names.length === 0) return;
    const folders = change.names.map(folderOf);
    const variables = folders.flatMap((folder) => [...variablesOf(root, folder).keys()]);
    // Their own scripts delete the data, so they go before them.
    if (withData && isDevelopment(root)) await backendHere(runner)("remove-data", folders);
    await change.apply();
    if (withData) forgetVariables(root, variables);
  } finally {
    change.dispose();
  }
  if (isDevelopment(root)) await installDependencies(runner);
  if (readEnv(root)) tellAdded(root, log);
  log(isDevelopment(root) ? 'Start "npm run dev" again.' : 'Run "./moduler deploy" to use it.');
}

/** @returns Whether the data of the packages to remove goes too. */
async function askData(prompter: Prompter): Promise<boolean> {
  const answer = await prompter.choice({
    name: "MODULER_DELETE_DATA",
    label: "Delete their data too: accounts, keys, variables, and the texts of a theme?",
    options: { keep: "No: keep it, for the day they come back", delete: "Yes: delete it" },
    current: "keep",
  });
  return answer === "delete";
}

/** @returns Whether the store of this folder runs, or ran, in the containers of this server. */
const isServer = async (root: string, store: Store): Promise<boolean> =>
  !isDevelopment(root) && (await store.isDeployed());

/**
 * Find what runs the store: its containers, or the applications of a developer.
 *
 * @param context The store.
 * @returns The containers; null on the computer of a developer.
 * @throws {CommandError} If there is no store here.
 */
async function containersOf({ root, runner, store }: Context): Promise<Stack | null> {
  if (isDevelopment(root)) return null;
  if (await isServer(root, store)) return new Stack(readEnv(root)!, runner);
  throw new CommandError("There is no store here yet: ./moduler deploy.");
}

/** Use modules, or stop using them. @throws {CommandError} If the store refuses. */
async function turn(state: "on" | "off", names: readonly string[], context: Context) {
  const folders = names.map((name) => folderOf(fullName(name)));
  if (!folders.every(isModule)) {
    throw new CommandError("A store always shows one theme: choose another one in the admin.");
  }
  const stack = await containersOf(context);
  const run: RunScript = stack
    ? (name, args) => stack.script(name, args)
    : backendHere(context.runner);
  await run("turn", [state, ...folders]);
}

/**
 * Move products, pages and customers between the store and a file.
 *
 * @param action Which way.
 * @param names The file, after the kind of content if only one goes.
 * @param context The store.
 * @throws {CommandError} If there is no store here, or it cannot be done.
 */
async function transfer(
  action: "import" | "export",
  names: readonly string[],
  context: Context,
): Promise<void> {
  const [kind, file] = names.length > 1 ? names : [undefined, names[0]!];
  if (kind !== undefined && !(FILE_KINDS as readonly string[]).includes(kind)) {
    throw new CommandError(`"${kind}" is no kind of content: ${FILE_KINDS.join(", ")}.`);
  }
  const { root, runner, log } = context;
  const work = new Transfer(root, runner, await containersOf(context), log);
  await work[action](file!, kind as FileKind | undefined);
}

/** Check a theme or a module, and write its archive in the current folder. */
function writeArchive(folder: string, log: (line: string) => void): void {
  const { file, content } = pack(resolve(folder));
  if (existsSync(file)) throw new CommandError(`${file} exists already: delete it first.`);
  writeFileSync(file, content);
  log(`${file} is written. In another store: ./moduler add ${file}`);
}

/**
 * Do what the admin asks for, until the program is stopped or its own files change.
 *
 * @param root The folder of the store.
 * @param isUnsignedAllowed Whether a package may come without the signature of npm.
 */
async function runInstaller(root: string, isUnsignedAllowed: boolean): Promise<void> {
  const runner = new ProcessRunner(root);
  const packagesWith = (log: (line: string) => void) =>
    new Packages(root, runner, log, isUnsignedAllowed ? undefined : readKeys);
  const silent = packagesWith(() => undefined);
  const installer = new Installer(root, {
    search: () => silent.search(),
    catalog: (known) => silent.catalog(known),
    change: ({ action, names, isAutomatic, withData, archive }, log) => {
      const store = new Store(root, runner, new EnvironmentPrompter({}), {}, log);
      const options = { packages: packagesWith(log), isLenient: isAutomatic, withData };
      return alone(root, () => store.change(action, archive ? [archive] : names, options));
    },
    nightAt: () => hourAfter(readEnv(root)?.get("BACKUP_AT") || "02:30"),
  });
  const own = import.meta.dirname;
  const versionOf = () =>
    readdirSync(own)
      .map((file) => statSync(join(own, file), { throwIfNoEntry: false })?.mtimeMs)
      .join();
  const version = versionOf();
  installer.beat();
  const heart = setInterval(() => installer.beat(), BEAT_EVERY_MS);
  console.log("The installer waits for the admin.");
  // An update of the store brings its own version of this program: systemd starts it again, once
  // the update is over.
  while (isBusy(root) || versionOf() === version) {
    await installer.work();
    await sleep(LOOK_EVERY_MS);
  }
  clearInterval(heart);
}

/** @param time A time such as `02:30`, at which the backup starts. @returns An hour later. */
function hourAfter(time: string): string {
  const [hours, minutes] = time.split(":");
  return `${(Number(hours) + 1) % 24}:${minutes}`;
}

/** Run the command of the arguments. */
async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      "no-questions": { type: "boolean" },
      "allow-unsigned": { type: "boolean" },
      "delete-data": { type: "boolean" },
      help: { type: "boolean" },
    },
  });
  const [command, ...names] = positionals;
  const [argument] = names;
  // The files that the operator names are in their folder, not in the one of the store.
  const root = resolve(import.meta.dirname, "../..");
  // Without a terminal, a question would wait for ever.
  const isSilent = values["no-questions"] || !process.stdin.isTTY;
  const prompter = isSilent ? new EnvironmentPrompter(process.env) : new TerminalPrompter();
  const log = (line: string) => console.log(line);
  const runner = new ProcessRunner(root);
  const store = new Store(root, runner, prompter, isSilent ? process.env : {}, log);
  const packages = new Packages(root, runner, log);
  const context = { root, runner, prompter, packages, store, log };
  if (command === "setup") return alone(root, () => runSetup(context));
  if (command === "deploy") return alone(root, () => deploy(store, prompter));
  if (command === "list") return showPackages(packages);
  const isChange = command === "update" ? names.some(isPackageName) : names.length > 0;
  if (command && Object.hasOwn(CHANGES, command) && isChange) {
    return alone(root, () =>
      changePackages(CHANGES[command]!, names, context, values["delete-data"]),
    );
  }
  if (command === "update") return alone(root, () => store.update(argument));
  if (command === "installer") return runInstaller(root, values["allow-unsigned"] ?? false);
  if ((command === "on" || command === "off") && argument) {
    return alone(root, () => turn(command, names, context));
  }
  if (command === "pack" && argument) return writeArchive(argument, log);
  if ((command === "import" || command === "export") && [1, 2].includes(names.length)) {
    return alone(root, () => transfer(command, names, context));
  }
  if (command === "backup") return alone(root, () => store.backup());
  if (command === "restore" && argument) return alone(root, () => store.restore(argument));
  console.log(USAGE);
  if (!values.help) process.exitCode = 64;
}

main().catch((error: unknown) => {
  // A message is enough for what the operator can fix; the rest is a defect to report.
  const isExpected =
    error instanceof CommandError ||
    String((error as { code?: string }).code).startsWith("ERR_PARSE_ARGS");
  const [message] = String((error as Error).message).split(". To specify a positional");
  console.error(isExpected ? `\n${message}` : error);
  process.exitCode = 1;
});
