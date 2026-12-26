import { setTimeout as sleep } from "node:timers/promises";
import { CommandError, type EnvFile } from "./env-file.js";
import type { Runner, RunOptions } from "./runner.js";

/** The parts of the store itself, apart from its data and its tools. */
const APPS = ["backend", "worker", "storefront"] as const;
const IMAGES = ["backend", "storefront", "backup"] as const;
/** What a new store starts without. The certificates of Caddy stay: they are counted. */
const DATA = ["postgres", "redis", "uploads", "store-key", "clickhouse"] as const;
/** Folder of the uploaded files in the backend's image. */
const UPLOADS = "/app/apps/backend/.medusa/server/static";

export interface StoreState {
  products: number;
  operators: number;
}

/** The containers of a store, as `compose.yaml` describes them. */
export class Stack {
  /**
   * @param env The `.env` of the store.
   * @param runner Runs Docker.
   * @param patience How long an app may take to answer, in milliseconds.
   */
  constructor(
    private readonly env: EnvFile,
    private readonly runner: Runner,
    private readonly patience = 180_000,
  ) {}

  /** Get the images of the release: from the registry when there is one, or by building them. */
  async prepare(): Promise<void> {
    const isRegistry = this.env.get("IMAGE_PREFIX")?.includes("/");
    await this.#compose(["--profile", "backup", isRegistry ? "pull" : "build", ...IMAGES]);
  }

  /**
   * Update the database, then start or update everything.
   *
   * @param settings The first settings of a new store, by their name. Those that the database
   *   has already stay as they are.
   * @throws {CommandError} If a part does not start or does not answer.
   */
  async start(settings?: Readonly<Record<string, string>>): Promise<void> {
    await this.#compose(["up", "--detach", "--remove-orphans"], {
      ...(settings && { env: { SETUP_SETTINGS: JSON.stringify(settings) } }),
    });
    const deadline = Date.now() + this.patience;
    while (!(await this.#isHealthy())) {
      if (Date.now() > deadline) throw new CommandError("The store does not answer.");
      await sleep(Math.min(2000, this.patience));
    }
  }

  /** Remove the apps, so that nothing writes during a restoration and no old page stays. */
  async removeApps(): Promise<void> {
    await this.#compose(["rm", "--stop", "--force", ...APPS]);
  }

  /** @returns What the database holds; zeros when it is new. */
  async state(): Promise<StoreState> {
    const text = await this.#backup(["state"], { capture: true });
    const [products = 0, operators = 0] = (text.split("\n").at(-1) ?? "").split(" ").map(Number);
    return { products, operators };
  }

  /** @returns Whether this server already keeps data of the store. */
  async hasData(): Promise<boolean> {
    return (await this.#volumes()).length > 0;
  }

  /**
   * Write the databases, and the uploaded files if asked, to a file.
   *
   * @param file The file.
   * @param withUploads Whether the uploaded files go too.
   */
  async export(file: string, withUploads: boolean): Promise<void> {
    await this.#backup(["export", withUploads ? "all" : "databases"], { output: file });
  }

  /**
   * Replace the data of the store. The apps must be stopped.
   *
   * @param source A file of {@link export}, or null for the last nightly backup.
   * @param uploads Where the uploaded files can be written for a moment.
   */
  async import(source: string | null, uploads: string): Promise<void> {
    await this.#backup(source ? ["import"] : ["import", "latest"], {
      ...(source && { input: source }),
      output: uploads,
    });
    const extract = ["--entrypoint", "tar", "migrate", "x", "-C", UPLOADS];
    await this.#compose(["run", "--rm", "-T", "--no-deps", ...extract], { input: uploads });
  }

  /** Delete the data of the store, apart from its certificates. */
  async wipe(): Promise<void> {
    await this.#compose(["--profile", "*", "down", "--remove-orphans"]);
    const names = (await this.#volumes()).filter((name) =>
      DATA.some((volume) => name === `${this.#project}_${volume}`),
    );
    if (names.length > 0) await this.runner.run(["docker", "volume", "rm", ...names]);
  }

  /** @param email The operator. @param password Their password, which only this call sees. */
  async createOperator(email: string, password: string): Promise<void> {
    // In the environment, because every user of the server can read the arguments of a program.
    await this.#script("operator", ["-e", "OPERATOR_EMAIL", "-e", "OPERATOR_PASSWORD"], {
      env: { OPERATOR_EMAIL: email, OPERATOR_PASSWORD: password },
    });
  }

  /** Add the sample products, if the store has none. */
  async addSamples(): Promise<void> {
    await this.#script("demo");
  }

  /** @param releases The releases to keep. Delete the images of the others. */
  async forgetImages(releases: readonly string[]): Promise<void> {
    const prefix = this.env.get("IMAGE_PREFIX") ?? "store";
    for (const image of IMAGES) {
      const list = ["docker", "image", "ls", "--format", "{{.Tag}}", `${prefix}-${image}`] as const;
      const tags = (await this.runner.run(list, { capture: true })).split("\n");
      for (const tag of tags.filter((name) => name && name !== "<none>")) {
        if (releases.includes(tag)) continue;
        // Another store of this server may still run it: Docker then refuses, and that is fine.
        await this.runner
          .run(["docker", "image", "rm", `${prefix}-${image}:${tag}`], { capture: true })
          .catch(() => undefined);
      }
    }
  }

  /** @returns Whether every app answers. */
  async #isHealthy(): Promise<boolean> {
    const text = await this.#compose(["ps", "--format", "json", ...APPS], { capture: true });
    // One object a line, or one list in the first versions of Compose.
    const services = text
      .split("\n")
      .filter(Boolean)
      .flatMap((line) => JSON.parse(line) as { Service: string; Health: string }[]);
    return APPS.every((app) =>
      services.some(({ Service, Health }) => Service === app && Health === "healthy"),
    );
  }

  get #project(): string {
    return this.env.get("COMPOSE_PROJECT_NAME") ?? "store";
  }

  /** @returns The volumes of this store. */
  async #volumes(): Promise<string[]> {
    const label = `label=com.docker.compose.project=${this.#project}`;
    const text = await this.runner.run(["docker", "volume", "ls", "--quiet", "--filter", label], {
      capture: true,
    });
    return text.split("\n").filter((name) => name && !name.endsWith("_caddy"));
  }

  #script(name: string, args: string[] = [], options?: RunOptions): Promise<string> {
    const command = ["medusa", "exec", `./src/scripts/${name}.js`];
    return this.#compose(["run", "--rm", "-T", ...args, "migrate", ...command], options);
  }

  #backup(args: string[], options: RunOptions): Promise<string> {
    return this.#compose(["run", "--rm", "-T", "backup", ...args], options);
  }

  #compose(args: string[], options: RunOptions = {}): Promise<string> {
    // Compose prefers the environment to `.env`, which must be what counts here.
    return this.runner.run(["docker", "compose", ...args], {
      ...options,
      without: this.env.names(),
    });
  }
}
