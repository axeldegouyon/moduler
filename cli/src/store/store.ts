import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { applyFolders } from "../server/applier.ts";
import { removalOf } from "../server/backend.ts";
import { Backups, CODE, ENV, readBackup } from "./backups.ts";
import { EnvFile } from "./env-file.ts";
import { CommandError } from "../errors.ts";
import { FIRST_THEME, flagOf, folderOf, fullName, isModule } from "../packages/package-names.ts";
import { variablesOf, writePackageEnv } from "../packages/package-env.ts";
import { Packages, type PackageTask, type Removal } from "../packages/packages.ts";
import { ENV_FILE, workFolder } from "./paths.ts";
import type { Prompter } from "../prompts/prompter.ts";
import { databaseProblem, missingIdentity } from "../prompts/questions.ts";
import type { Runner } from "../server/runner.ts";
import { type Image, Stack } from "../server/stack.ts";
import { addMissing, forgetVariables, readEnv, saveEnv } from "./store-env.ts";

/** The keys that read what the data holds: they go with it. */
const DATA_KEYS = ["MODULER_ENCRYPTION_KEY", "MODULER_SIGNING_SECRET"];
const PASSWORD_LENGTH = 12;
const COMMIT = /^[0-9a-f]{40}$/;

/** What a restoration works with. */
interface Restoration {
  /** The variables of the store. */
  env: EnvFile;
  /** Those of the backup; null when it has none. */
  saved: EnvFile | null;
  /** The backup; null for the last one off this server. */
  source: string | null;
  /** A folder with the {@link CODE} of the backup. */
  work: string;
}

/** What the operator does with a store on a server. */
export class Store {
  readonly #root: string;
  readonly #runner: Runner;
  readonly #prompter: Prompter;
  readonly #log: (line: string) => void;
  readonly #backups: Backups;

  /**
   * @param root The folder of the store.
   * @param runner Runs Docker, Git and npm.
   * @param prompter Answers the questions.
   * @param log Tells the operator what happens.
   */
  constructor(root: string, runner: Runner, prompter: Prompter, log: (line: string) => void) {
    this.#root = root;
    this.#runner = runner;
    this.#prompter = prompter;
    this.#log = log;
    this.#backups = new Backups(root, runner, log);
  }

  /** @returns Whether a store runs, or ran, on this server. */
  async isDeployed(): Promise<boolean> {
    const env = readEnv(this.#root);
    return env !== null && (await this.#stack(env).hasData());
  }

  /**
   * Build the store and start it, with the variables that it has. The database is kept, or created
   * with what a new store starts with.
   *
   * @throws {CommandError} If something is missing, or a step fails.
   */
  async deploy(): Promise<void> {
    const before = this.#env();
    const env = this.#env();
    const stack = this.#stack(env);
    let operator: { email: string; password: string } | null;
    try {
      if (!stack.isFromRegistry && !this.#packages.hasTheme()) {
        await this.#packages.change([{ action: "install", source: FIRST_THEME }]);
      }
      // The questions come before the images, which take minutes.
      await this.#prepare(env, ["backup"]);
      operator = await this.#askOperator(env, stack);
      await this.#prepare(env);
    } catch (error) {
      // What runs still has the images of before.
      saveEnv(this.#root, before);
      throw error;
    }
    await this.#start(env);
    if (operator) await stack.createOperator(operator.email, operator.password);
    await this.#openPages(stack);
    this.#tellAddresses(env);
    if (operator) {
      this.#log("Nobody can order yet: turn a payment on, then open the checkout in the settings.");
    }
  }

  /**
   * Move the store to a commit of its repository, after a backup of its database. When the
   * new version does not answer, the one before it comes back.
   *
   * @param commit The full id of the commit; the last one of the main branch by default.
   * @param tasks The themes and the modules to update with it.
   * @param isLenient Whether one that the store changed is left as it is, instead of stopping all.
   * @throws {CommandError} If the commit is not one of the main branch, or the update failed.
   */
  async update(
    commit?: string,
    tasks: readonly PackageTask[] = [],
    isLenient = false,
  ): Promise<void> {
    if (commit !== undefined && !COMMIT.test(commit)) {
      throw new CommandError("Give the full id of a commit.");
    }
    this.#env();
    const before = await this.#head();
    await this.#runner.run(["git", "fetch", "--quiet", "origin"]);
    // Only a clone knows the main branch, and only the one of its first day.
    await this.#runner.run(["git", "remote", "set-head", "origin", "--auto"], { capture: true });
    const target =
      commit ?? (await this.#runner.run(["git", "rev-parse", "origin/HEAD"], { capture: true }));
    // GitHub's key can start an update, but only of what was merged.
    await this.#runner
      .run(["git", "merge-base", "--is-ancestor", target, "origin/HEAD"])
      .catch(() => Promise.reject(new CommandError("This commit is not in the main branch.")));
    if (target === before) {
      this.#log("The store has this version already");
      if (tasks.length > 0) await this.change(tasks, { isLenient });
      return;
    }
    // What was installed on this server is not in the repository: the copy brings it back.
    const mine = await this.#packages.changedHere();
    await this.#replace("update", {
      change: async (copy) => {
        this.#packages.clear(mine);
        await this.#checkout(target);
        // The repository may leave its theme to npm from this commit on.
        const themes = this.#packages.missingFrom(copy).filter((folder) => !isModule(folder));
        const kept = this.#packages.hasTheme() ? mine : [...new Set([...mine, ...themes])];
        if (kept.length > 0) await this.#packages.bringBack(copy, kept);
        if (tasks.length > 0) await this.#packages.change(tasks, isLenient);
      },
      undo: async (copy) => {
        await this.#checkout(before);
        this.#packages.restore(copy);
      },
    });
    this.#log(`The store runs on ${target.slice(0, 7)}`);
  }

  /**
   * Install, update and remove themes and modules, and put the result in service: one build and
   * one start for all of them. When the store does not answer, it comes back as it was.
   *
   * @param tasks What to do.
   * @param options What installs them, and whether one that the store changed is left as it is
   *   instead of stopping everything.
   * @throws {CommandError} If the images come from a registry, a package to remove is in use, or
   *   the change failed.
   */
  async change(
    tasks: readonly PackageTask[],
    options: { packages?: Pick<Packages, "prepare">; isLenient?: boolean } = {},
  ): Promise<void> {
    const { packages = this.#packages, isLenient = false } = options;
    const stack = this.#stack(this.#env());
    if (stack.isFromRegistry) {
      throw new CommandError(
        "The images of this store are built elsewhere: change its modules in its repository.",
      );
    }
    await this.#refuseUsed(tasks, stack);
    const change = await packages.prepare(tasks, isLenient);
    try {
      if (change.folders.length === 0) return this.#log("There is nothing to change");
      const { removed } = change;
      // Read now: they are in the folders that go.
      const variables = new Map(
        removed.map(({ folder }) => [folder, [...variablesOf(this.#root, folder).keys()]]),
      );
      await this.#replace("modules", {
        change: change.apply,
        undo: async (copy) => this.#packages.restore(copy),
        ...(removed.length > 0 && {
          finish: (release: string) => this.#runRemoval(removed, variables, release),
        }),
      });
      this.#log("The store runs with this change");
    } finally {
      change.dispose();
    }
  }

  /** @param path Where the backup goes; in `local/backups/` by default. */
  async backup(path?: string): Promise<void> {
    const env = this.#env();
    await this.#withCopy(async (copy) => {
      const name = await this.#backups.save(copy, this.#stack(env), { path });
      this.#log(`${name} is written. It holds the secrets of the store: keep it in a safe place.`);
    });
  }

  /** Send a backup off this server. @throws {CommandError} If the store has no place for it. */
  async backupOutside(): Promise<void> {
    await this.#stack(this.#outside()).backupOutside();
    this.#log("The backup is off this server");
  }

  /**
   * Replace the data of the store with a backup. On a new server, the variables of the store come
   * from it too.
   *
   * @param path The backup; the last one of `local/backups/` that a person made by default.
   * @throws {CommandError} If there is no such backup, or the address typed is not the store's.
   */
  async restore(path?: string): Promise<void> {
    const source = this.#backups.find(path);
    const known = readEnv(this.#root);
    await this.#withWork("restored", async (work) => {
      const saved = await readBackup(source, work);
      if (!known) this.#log("The variables of the store come from the backup");
      await this.#restore({ env: known ?? saved, saved: known && saved, source, work });
    });
  }

  /** Replace the data of the store with the last backup that is off this server. */
  async restoreOutside(): Promise<void> {
    const env = this.#outside();
    await this.#withWork("restored", async (work) => {
      const stack = this.#stack(env);
      await this.#prepare(env, ["backup"]);
      const archive = join(work, "code.tar");
      await stack.exportCode(archive);
      mkdirSync(join(work, CODE));
      await this.#runner.run(["tar", "-xf", archive, "-C", join(work, CODE)]);
      await this.#restore({ env, saved: null, source: null, work });
    });
  }

  /** Replace the data of the store, which comes back as it was if the backup cannot be read. */
  async #restore({ env, saved, source, work }: Restoration): Promise<void> {
    const before = readEnv(this.#root);
    const stack = this.#stack(env);
    // Git does not keep the packages of npm, and the data counts on them. The images of a registry
    // have those of the repository.
    const missing = stack.isFromRegistry ? [] : this.#packages.missingFrom(join(work, CODE));
    let isStopped = false;
    try {
      await this.#prepare(env, ["backup"]);
      const { products, operators } = await stack.state();
      if (products + operators > 0) {
        await this.#withCopy((copy) => this.#backups.save(copy, stack, { reason: "restore" }));
        await this.#confirmReplacement(env);
      }
      if (missing.length > 0) await this.#packages.bringBack(join(work, CODE), missing);
      if (saved) this.#takeVariables(env, saved, missing);
      await this.#prepare(env);
      this.#log("Restoring the backup");
      isStopped = true;
      await stack.removeApps();
      await stack.importDatabase(source, join(work, "uploads.tar"));
    } catch (error) {
      this.#packages.clear(missing);
      if (before) saveEnv(this.#root, before);
      if (before && isStopped) await this.#start(before);
      const why = error instanceof Error ? error.message : String(error);
      throw new CommandError(`${why} The data of the store did not change.`, { cause: error });
    }
    await stack.importUploads(join(work, "uploads.tar"));
    await this.#start(env);
    await this.#openPages(stack);
    this.#tellAddresses(env);
  }

  /**
   * Take the keys of the data from its backup, and the variables of the packages that came with it:
   * a new random secret could not read what the former one encrypted.
   *
   * @param env The variables of the store.
   * @param saved Those of the backup.
   * @param folders The packages.
   */
  #takeVariables(env: EnvFile, saved: EnvFile, folders: readonly string[]): void {
    const known = env.names();
    const others = folders
      .flatMap((folder) => [...variablesOf(this.#root, folder).keys()])
      .filter((name) => !known.has(name));
    for (const name of [...DATA_KEYS, ...others]) {
      const value = saved.get(name);
      if (value !== undefined) env.set(name, value);
    }
  }

  /**
   * Change the code of the store, build it while the store runs, then put it in service. When the
   * new version does not answer, the one before it comes back.
   *
   * @param reason Why, which ends the name of the backup made first.
   * @param steps How to change the code, how to undo it from a copy of the packages, and what is
   *   left to do with the images of the version before once the new one is in service.
   * @throws {CommandError} If the new version is not in service.
   */
  async #replace(
    reason: "update" | "modules",
    steps: {
      change: (copy: string) => Promise<void>;
      undo: (copy: string) => Promise<void>;
      finish?: (release: string) => Promise<void>;
    },
  ): Promise<void> {
    const previous = this.#env();
    const release = previous.get("RELEASE") ?? "latest";
    previous.set("RELEASE", release);
    await this.#withCopy(async (folder) => {
      await this.#backups.save(folder, this.#stack(previous), { reason });
      const copy = join(folder, CODE);
      let isStarted = false;
      try {
        await steps.change(copy);
        const next = this.#env();
        await this.#prepare(next);
        isStarted = true;
        await this.#start(next);
      } catch (error) {
        // The last message says why: it is the one that the alert of a night update repeats.
        const why = `The change failed: ${error instanceof Error ? error.message : String(error)}`;
        this.#log(why);
        await steps.undo(copy);
        // The version before may read other variables than the new one.
        saveEnv(this.#root, previous);
        if (!isStarted) throw new CommandError(`${why} Nothing changed in the store that runs.`);
        this.#log("Going back to the version before it");
        await this.#start(previous);
        await this.#openPages(this.#stack(previous));
        throw new CommandError(`${why} The store runs on its previous version again.`);
      }
    });
    const now = this.#env();
    const stack = this.#stack(now);
    await this.#openPages(stack);
    await steps.finish?.(release);
    await stack.forgetImages([now.get("RELEASE")!, release]);
  }

  /**
   * Run the remove scripts of themes and modules that the store does not have any more. Only the
   * version before has these scripts. The store works in any case.
   *
   * @param removed The themes and the modules.
   * @param variables Their variables, by folder. The store forgets those whose data goes.
   * @param release The version before.
   */
  async #runRemoval(
    removed: readonly Removal[],
    variables: ReadonlyMap<string, readonly string[]>,
    release: string,
  ): Promise<void> {
    const env = this.#env();
    const values = Object.fromEntries(
      [...variables.values()].flat().map((name) => [name, env.get(name) ?? ""]),
    );
    const gone = removed.filter(({ keepsData }) => !keepsData).map(({ folder }) => folder);
    if (gone.length > 0) this.#log(`Deleting the data of ${gone.join(", ")}`);
    try {
      for (const command of removalOf(removed)) {
        await this.#stack(env).command(command, { ...values, RELEASE: release });
      }
      forgetVariables(
        this.#root,
        gone.flatMap((folder) => variables.get(folder)!),
      );
    } catch {
      this.#log(
        gone.length > 0
          ? "The data is still there. To delete it: add them again, then remove them."
          : "A remove script failed. The store works, and its data is still there.",
      );
    }
  }

  /** @returns The variables of the store. */
  #env(): EnvFile {
    const env = readEnv(this.#root);
    if (!env) throw new CommandError(`There is no ${ENV_FILE} yet: run ./moduler setup --store.`);
    return env;
  }

  /** @returns The variables of the store, if it has a place for its backups off this server. */
  #outside(): EnvFile {
    const env = this.#env();
    if (env.get("RESTIC_REPOSITORY")) return env;
    throw new CommandError(
      "The store has no place for its backups off this server: choose one with ./moduler setup --store.",
    );
  }

  #stack(env: EnvFile): Stack {
    return new Stack(env, this.#runner);
  }

  /** @param commit Where the code of the store goes, whatever this server changed in it. */
  async #checkout(commit: string): Promise<void> {
    await this.#runner.run(["git", "checkout", "--quiet", "--force", "--detach", commit]);
  }

  get #packages(): Packages {
    return new Packages(this.#root, this.#runner, this.#log);
  }

  /** @returns The commit of the folder. */
  #head(): Promise<string> {
    return this.#runner.run(["git", "rev-parse", "HEAD"], { capture: true });
  }

  /**
   * Name what is about to run. Themes and modules that are only on this server give another name,
   * so that the images of the version before stay there to come back to.
   *
   * @param isFromRegistry Whether the images come from the repository, whatever this server has.
   * @returns The tag of the images.
   */
  async #release(isFromRegistry: boolean): Promise<string> {
    // Without Git, the packages are all there is to tell two releases apart.
    const head = await this.#head().catch(() => null);
    if (head && (isFromRegistry || (await this.#packages.changedHere()).length === 0)) return head;
    return `${head ?? "store"}-${this.#packages.fingerprint()}`;
  }

  /**
   * Save the variables, with the release they are for, and get its images.
   *
   * @param env The variables of the store.
   * @param images The images; all of them by default.
   * @throws {CommandError} If no container could reach the database, or an image has a problem.
   */
  async #prepare(env: EnvFile, images?: readonly Image[]): Promise<void> {
    const added = addMissing(this.#root, env);
    if (added.length > 0) this.#log(`Added to ${ENV_FILE}: ${added.join(", ")}`);
    const problem = databaseProblem(env.get("DATABASE_URL") ?? "postgres://postgres");
    if (problem) throw new CommandError(`DATABASE_URL: ${problem}`);
    const { isFromRegistry } = this.#stack(env);
    if (!isFromRegistry) await this.#packages.lockMissing();
    env.set("RELEASE", await this.#release(isFromRegistry));
    saveEnv(this.#root, env);
    // Docker would make the folders that it cannot find, for its own user.
    applyFolders(this.#root);
    this.#log(images ? "Preparing the tools" : "Preparing the images");
    await this.#stack(env).prepare(images);
  }

  /** @param env The variables of the store. */
  async #start(env: EnvFile): Promise<void> {
    this.#log("Updating the database and starting the store");
    writePackageEnv(this.#root, env);
    await this.#stack(env).start();
  }

  /** Get the pages ready. The store works without it, so a failure stops nothing. */
  async #openPages(stack: Stack): Promise<void> {
    this.#log("Preparing the most visited pages");
    try {
      const { opened, failed, skipped } = await stack.openPages();
      const others = [failed && `failed: ${failed}`, skipped && `left for later: ${skipped}`];
      this.#log([`Pages ready: ${opened}`, ...others.filter(Boolean)].join(", "));
    } catch {
      this.#log("The pages were not prepared: each one is slower the first time it opens.");
    }
  }

  /** @throws {CommandError} If the store works with one of the packages to remove. */
  async #refuseUsed(tasks: readonly PackageTask[], stack: Stack): Promise<void> {
    const folders = tasks.flatMap(({ action, source }) =>
      action === "remove" && typeof source === "string" ? [folderOf(fullName(source))] : [],
    );
    if (folders.length === 0) return;
    const used = await stack.used();
    const folder = folders.find((one) => used.includes(one));
    if (!folder) return;
    const flag = flagOf(folder.replace(/^local\/(module|theme)s\//, "$1-"));
    throw new CommandError(
      isModule(folder)
        ? `The store uses ${folder}: turn it off first, with ./moduler deactivate ${flag}.`
        : `The store shows ${folder}: choose another theme first, with ./moduler activate --theme.`,
    );
  }

  /** @param work Works in a folder that goes after. */
  async #withWork<T>(name: string, work: (folder: string) => Promise<T>): Promise<T> {
    const folder = workFolder(this.#root, name);
    try {
      return await work(folder);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  }

  /** @param work Works with a copy of the variables, the themes and the modules of the store. */
  #withCopy<T>(work: (copy: string) => Promise<T>): Promise<T> {
    return this.#withWork("copy", async (copy) => {
      this.#env().save(join(copy, ENV));
      this.#packages.save(join(copy, CODE));
      return work(copy);
    });
  }

  /** @throws {CommandError} If the address typed is not the store's. */
  async #confirmReplacement(env: EnvFile): Promise<void> {
    const name = env.get("STORE_ADDRESS")!;
    const answer = await this.#prompter.text({
      name: "MODULER_REPLACE_STORE",
      label: `This replaces the data of "${name}" on this server. Type its address to go on`,
      check: (text) => (text === name ? undefined : `The address is "${name}".`),
    });
    if (answer !== name) throw new CommandError("Stopped.");
  }

  /**
   * Ask for the first operator of a store that has none. No file keeps their password.
   *
   * @returns The operator; null when the store has one.
   * @throws {CommandError} If a new store does not know its name or its company.
   */
  async #askOperator(
    env: EnvFile,
    stack: Stack,
  ): Promise<{ email: string; password: string } | null> {
    const { products, operators } = await stack.state();
    if (operators > 0) return null;
    const missing = products === 0 ? missingIdentity(env) : [];
    if (missing.length > 0) {
      throw new CommandError(
        `A new store needs ${missing.join(", ")}: run ./moduler setup --store.`,
      );
    }
    const email = await this.#prompter.text({
      name: "MODULER_OPERATOR_EMAIL",
      label: "Email of the first operator",
      check: (text) => (/^[^\s@]+@[^\s@]+$/.test(text) ? undefined : "Write an email address."),
    });
    const password = await this.#prompter.text({
      name: "MODULER_OPERATOR_PASSWORD",
      label: `Their password, ${PASSWORD_LENGTH} characters at least`,
      isSecret: true,
      check: (text) =>
        text.length >= PASSWORD_LENGTH ? undefined : `${PASSWORD_LENGTH} characters at least.`,
    });
    return { email, password };
  }

  #tellAddresses(env: EnvFile): void {
    this.#log(`Store: https://${env.get("STORE_ADDRESS")}`);
    this.#log(`Admin: https://${env.get("ADMIN_ADDRESS")}`);
    this.#log("Set up a second factor in your profile: the admin stays closed without one.");
  }
}
