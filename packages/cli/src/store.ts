import { existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { CommandError, EnvFile } from "./env-file.js";
import type { Prompter } from "./prompter.js";
import { Questions } from "./questions.js";
import type { Runner } from "./runner.js";
import { newEnv, readEnv, setup } from "./setup.js";
import { Stack } from "./stack.js";

/** What a new store takes from the one before it: how it lives on this server. */
const SERVER_SETTINGS = [
  "COMPOSE_PROJECT_NAME",
  "IMAGE_PREFIX",
  "HTTP_PORT",
  "HTTPS_PORT",
  "STATUS_PORT",
  "LOG_DRIVER",
  "BUILD_NETWORK",
];
/** How many of the backups made before an update stay on the server. */
const KEPT_UPDATES = 3;
const PASSWORD_LENGTH = 12;
const COMMIT = /^[0-9a-f]{40}$/;

/** What the operator does with a store on a server. */
export class Store {
  /**
   * @param root The folder of the store.
   * @param runner Runs Docker, Git and npm.
   * @param prompter Answers the questions.
   * @param variables The environment, whose variables of `.env.example` replace those of `.env`.
   * @param log Tells the operator what happens.
   */
  constructor(
    private readonly root: string,
    private readonly runner: Runner,
    private readonly prompter: Prompter,
    private readonly variables: Readonly<Record<string, string | undefined>>,
    private readonly log: (line: string) => void,
  ) {}

  /**
   * Start the store with the `.env` it has. The database is kept, or created; an empty one can
   * receive a backup, or its first settings and operator.
   *
   * @throws {CommandError} If there is no `.env`, or a step fails.
   */
  async deploy(): Promise<void> {
    if (!existsSync(join(this.root, ".env"))) {
      throw new CommandError('There is no .env yet: choose "Create a new store".');
    }
    setup(this.root);
    const env = this.#env();
    this.#takeVariables(env);
    await this.#prepare(env);
    const stack = this.#stack(env);
    const { products, operators } = await stack.state();
    const isEmpty = products === 0 && operators === 0;
    if (isEmpty && (await this.#restoreInstead(env))) return;
    if (isEmpty) {
      const settings = await new Questions(env, this.prompter).identity();
      const { email, password } = await this.#askOperator();
      await this.#start(stack, settings);
      await stack.createOperator(email, password);
    } else await this.#start(stack);
    this.#tellAddresses(env);
  }

  /**
   * Change what `.env` says and keep the data. The settings of the store itself are in its admin.
   *
   * @throws {CommandError} If there is no `.env`, or the store refuses a setting.
   */
  async configure(): Promise<void> {
    const env = this.#env();
    this.#takeVariables(env);
    const questions = new Questions(env, this.prompter);
    const sections: Record<string, [label: string, ask: () => Promise<void>]> = {
      apply: ["Nothing more: apply the changes", async () => undefined],
      addresses: ["Domains", () => questions.addresses()],
      tools: ["Tools next to the store, backups", () => questions.tools()],
      email: ["Emails", () => questions.email()],
      marketing: ["Campaigns", () => questions.marketing()],
      analytics: ["Analytics and advertising", () => questions.analytics()],
      payments: ["Payments", () => questions.payments()],
      other: ["Another variable", () => questions.other()],
    };
    const options = Object.fromEntries(
      Object.entries(sections).map(([key, [label]]) => [key, label]),
    );
    for (let section = ""; this.prompter.isInteractive && section !== "apply";) {
      section = await this.prompter.choice({
        name: "MODULER_SECTION",
        label: "What do you want to change?",
        options,
        current: "apply",
      });
      await sections[section]![1]();
    }
    await this.#saveCopy("configure");
    await this.#prepare(env);
    await this.#start(this.#stack(env));
    this.#tellAddresses(env);
  }

  /**
   * Open a new store. One that exists on this server is saved, then replaced, only once the
   * operator typed its address.
   *
   * @throws {CommandError} If the address is not the right one, or a step fails.
   */
  async create(): Promise<void> {
    const old = readEnv(this.root);
    const env = newEnv(this.root);
    for (const name of SERVER_SETTINGS) {
      const value = old?.get(name);
      if (value) env.set(name, value);
    }
    this.#takeVariables(env);
    const hasData = await this.#stack(old ?? env).hasData();
    if (hasData && !old) {
      throw new CommandError(
        "This server keeps the data of a store, but its .env is missing. Put it back, or choose another COMPOSE_PROJECT_NAME.",
      );
    }

    const questions = new Questions(env, this.prompter);
    const settings = await questions.identity();
    await questions.addresses();
    await questions.database();
    await questions.tools();
    await questions.email();
    await questions.marketing();
    await questions.analytics();
    await questions.payments();
    const database = env.get("EXTERNAL_DATABASE_URL");
    if (hasData && database && database === old?.get("EXTERNAL_DATABASE_URL")) {
      throw new CommandError("This database holds the store to replace: give an empty one.");
    }
    const operator = await this.#askOperator();
    const wantsSamples = await this.prompter.choice({
      name: "MODULER_SAMPLE_PRODUCTS",
      label: "Sample products",
      options: { no: "No", yes: "Yes" },
      current: "no",
    });

    if (old) await this.#saveCopy("replace", hasData ? this.#stack(old) : undefined);
    if (old && hasData) {
      await this.#confirmReplacement(old);
      this.log("Deleting the data of the store before this one");
      await this.#stack(old).wipe();
    }
    await this.#prepare(env);
    const stack = this.#stack(env);
    const { products, operators } = await stack.state();
    if (products + operators > 0) {
      throw new CommandError("The database at this address holds a store: give an empty one.");
    }
    await this.#start(stack, settings);
    await stack.createOperator(operator.email, operator.password);
    if (wantsSamples === "yes") await stack.addSamples();
    this.#tellAddresses(env);
  }

  /**
   * Move the store to a commit of its repository, after a backup of its databases. When the
   * new version does not answer, the one before it comes back.
   *
   * @param commit The full id of the commit; the last one of the main branch by default.
   * @throws {CommandError} If the commit is not one of the main branch, or the update failed.
   */
  async update(commit?: string): Promise<void> {
    if (commit !== undefined && !COMMIT.test(commit)) {
      throw new CommandError("Give the full id of a commit.");
    }
    setup(this.root);
    const env = this.#env();
    const before = { commit: await this.#head(), release: env.get("RELEASE") ?? "latest" };
    await this.runner.run(["git", "fetch", "--quiet", "origin"]);
    const target =
      commit ?? (await this.runner.run(["git", "rev-parse", "origin/HEAD"], { capture: true }));
    // GitHub's key can start an update, but only of what was merged.
    await this.runner
      .run(["git", "merge-base", "--is-ancestor", target, "origin/HEAD"])
      .catch(() => Promise.reject(new CommandError("This commit is not in the main branch.")));
    await this.#saveCopy("update", this.#stack(env), false);

    try {
      await this.runner.run(["git", "checkout", "--quiet", "--detach", target]);
      setup(this.root);
      const next = this.#env();
      await this.#prepare(next);
      await this.#start(this.#stack(next));
    } catch (error) {
      this.log(`The update failed: ${error instanceof Error ? error.message : String(error)}`);
      this.log("Going back to the version before it");
      await this.runner.run(["git", "checkout", "--quiet", "--detach", before.commit]);
      const previous = this.#env();
      previous.set("RELEASE", before.release);
      previous.save(join(this.root, ".env"));
      await this.#start(this.#stack(previous));
      throw new CommandError("The store runs on its previous version again.");
    }
    await this.#stack(this.#env()).forgetImages([target, before.release]);
    // The next command runs with the tools of the new version.
    await this.runner.run(["npm", "run", "--silent", "tools"]);
    this.log(`The store runs on ${target.slice(0, 7)}`);
  }

  /** Save `.env`, the databases and the uploaded files on this server. */
  async backup(): Promise<void> {
    await this.#saveCopy("manual", this.#stack(this.#env()));
  }

  /**
   * Replace the data of the store with a backup.
   *
   * @param name A folder of `.store/backups`, or `latest` for the last nightly backup.
   * @throws {CommandError} If there is no such backup, or the address typed is not the store's.
   */
  async restore(name: string): Promise<void> {
    const env = this.#env();
    const source = this.#source(name);
    const stack = this.#stack(env);
    const { products, operators } = await stack.state();
    if (products + operators > 0) {
      await this.#saveCopy("restore", stack);
      await this.#confirmReplacement(env);
    }
    await this.#import(stack, source);
    this.#tellAddresses(env);
  }

  /** @returns The `.env` of the store. */
  #env(): EnvFile {
    const env = readEnv(this.root);
    if (!env) throw new CommandError("There is no .env in this folder.");
    return env;
  }

  #stack(env: EnvFile): Stack {
    return new Stack(env, this.runner);
  }

  /** Copy to `.env` the variables of the environment that a store knows. */
  #takeVariables(env: EnvFile): void {
    for (const name of env.names()) {
      const value = this.variables[name];
      if (value !== undefined && value !== (env.get(name) ?? "")) env.set(name, value);
    }
  }

  /** @returns The commit of the folder. */
  #head(): Promise<string> {
    return this.runner.run(["git", "rev-parse", "HEAD"], { capture: true });
  }

  /** Save the settings, with the release they are for, and get its images. */
  async #prepare(env: EnvFile): Promise<void> {
    // Without Git, there is one release only.
    env.set("RELEASE", await this.#head().catch(() => "latest"));
    env.save(join(this.root, ".env"));
    this.log("Preparing the images");
    await this.#stack(env).prepare();
  }

  /** @param stack The store. @param settings The first settings of a new one, by their name. */
  async #start(stack: Stack, settings?: Readonly<Record<string, string>>): Promise<void> {
    this.log("Updating the database and starting the store");
    await stack.start(settings);
  }

  /** @returns Whether a backup filled the empty database. */
  async #restoreInstead(env: EnvFile): Promise<boolean> {
    const local = this.#localBackups().filter((name) => !name.endsWith("-configure"));
    const options: Record<string, string> = { no: "No: start with an empty store" };
    if (env.get("RESTIC_REPOSITORY")) options.latest = "The last nightly backup";
    for (const name of local) options[name] = `The copy kept here, ${name}`;
    if (Object.keys(options).length === 1) return false;
    const answer = await this.prompter.choice({
      name: "MODULER_RESTORE",
      label: "The database is empty. Restore a backup?",
      options,
      current: "no",
    });
    if (answer === "no") return false;
    await this.#import(this.#stack(env), this.#source(answer));
    this.#tellAddresses(env);
    return true;
  }

  /** @returns The file of a backup, or null for the last nightly one. */
  #source(name: string): string | null {
    if (name === "latest") return null;
    const file = join(this.#folder, name, "data.tar");
    if (!this.#localBackups().includes(name) || !existsSync(file)) {
      const known = this.#localBackups().join(", ") || "none";
      throw new CommandError(`There is no backup "${name}". Those kept here: ${known}`);
    }
    return file;
  }

  async #import(stack: Stack, source: string | null): Promise<void> {
    this.log("Restoring the backup");
    await stack.removeApps();
    const uploads = join(this.#folder, "uploads.tar");
    mkdirSync(this.#folder, { recursive: true, mode: 0o700 });
    try {
      await stack.import(source, uploads);
    } finally {
      rmSync(uploads, { force: true });
    }
    await this.#start(stack);
  }

  get #folder(): string {
    return join(this.root, ".store", "backups");
  }

  /** @returns The names of the backups kept on this server, the last one first. */
  #localBackups(): string[] {
    if (!existsSync(this.#folder)) return [];
    return readdirSync(this.#folder, { withFileTypes: true })
      .flatMap((entry) => (entry.isDirectory() ? [entry.name] : []))
      .sort()
      .reverse();
  }

  /**
   * Save `.env`, and the data if there is a stack.
   *
   * @param reason Why, which ends the name of the folder.
   * @param stack Where the data is.
   * @param withUploads Whether the uploaded files are saved too.
   */
  async #saveCopy(reason: string, stack?: Stack, withUploads = true): Promise<void> {
    const name = `${new Date().toISOString().slice(0, 19).replaceAll(":", "-")}-${reason}`;
    const folder = join(this.#folder, name);
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    this.#env().save(join(folder, "env"));
    if (stack) {
      this.log(`Saving the data in .store/backups/${name}`);
      await stack.export(join(folder, "data.tar"), withUploads);
    }
    // Only the copies made by themselves go: nobody asked for them.
    for (const kind of ["-update", "-configure"]) {
      const old = this.#localBackups().filter((other) => other.endsWith(kind));
      for (const other of old.slice(KEPT_UPDATES)) {
        rmSync(join(this.#folder, other), { recursive: true });
      }
    }
  }

  /** @throws {CommandError} If the address typed is not the store's. */
  async #confirmReplacement(env: EnvFile): Promise<void> {
    const name = env.get("STORE_ADDRESS")!;
    const answer = await this.prompter.text({
      name: "MODULER_REPLACE_STORE",
      label: `This deletes the data of "${name}" from this server. Type its address to go on`,
      check: (text) => (text === name ? undefined : `The address is "${name}".`),
    });
    if (answer !== name) throw new CommandError("Stopped: the store was not changed.");
  }

  /** @returns The first operator of the store. */
  async #askOperator(): Promise<{ email: string; password: string }> {
    const email = await this.prompter.text({
      name: "MODULER_OPERATOR_EMAIL",
      label: "Email of the first operator",
      check: (text) => (/^[^\s@]+@[^\s@]+$/.test(text) ? undefined : "Write an email address."),
    });
    const password = await this.prompter.text({
      name: "MODULER_OPERATOR_PASSWORD",
      label: `Their password, ${PASSWORD_LENGTH} characters at least`,
      isSecret: true,
      check: (text) =>
        text.length >= PASSWORD_LENGTH ? undefined : `${PASSWORD_LENGTH} characters at least.`,
    });
    return { email, password };
  }

  #tellAddresses(env: EnvFile): void {
    this.log(`Store: https://${env.get("STORE_ADDRESS")}`);
    this.log(`Admin: https://${env.get("ADMIN_ADDRESS")}/app`);
    this.log("Set up a second factor in your profile: the admin stays closed without one.");
    const profiles = env.get("COMPOSE_PROFILES") ?? "";
    if (profiles.includes("analytics") || profiles.includes("marketing")) {
      this.log("To connect Umami or Dittofeed, open it, then run this command again.");
    }
  }
}
