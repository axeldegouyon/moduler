import { setTimeout as sleep } from "node:timers/promises";
import { CommandError, type EnvFile } from "./env-file.ts";
import { listOf } from "./prompter.ts";
import type { FirstAnswers } from "./questions.ts";
import type { Runner, RunOptions } from "./runner.ts";

/**
 * Run in a container with the name of a file: its folder travels as an archive, because the user
 * of the container could not read the files of the server, nor write there.
 */
const IMPORT = `mkdir /tmp/data && tar -x -C /tmp/data &&
  exec medusa exec ./src/scripts/import.js "/tmp/data/$1" $2`;
/** The messages go aside: the archive is what this writes. */
const EXPORT = `mkdir /tmp/data && medusa exec ./src/scripts/export.js "/tmp/data/$1" $2 >&2 &&
  cd /tmp/data && tar -c *`;

/** The parts of the store itself, apart from its data and its tools. */
const APPS = ["core", "worker", "storefront"] as const;
const IMAGES = ["core", "storefront", "backup"] as const;
/** The service of each tool that `COMPOSE_PROFILES` turns on. */
const TOOLS = { monitoring: "gatus", backup: "backup" } as const;
/** What a new store starts without. The certificates of Caddy stay: they are counted. */
const DATA = ["postgres", "redis", "uploads", "store-key"] as const;
/** Folder of the uploaded files in the image of the core. */
const UPLOADS = "/app/apps/core/.medusa/server/static";

/**
 * Runs in the container of the storefront, which holds the secret: it never leaves it. The
 * storefront stops by itself before this limit.
 */
const OPEN_PAGES = `
  fetch("http://127.0.0.1:" + (process.env.PORT || 3000) + "/api/store/prepare", {
    method: "POST",
    headers: { "x-moduler-revalidate": process.env.STOREFRONT_REVALIDATE_SECRET },
    signal: AbortSignal.timeout(180000),
  })
    .then((answer) => (answer.ok ? answer.text() : Promise.reject()))
    .then((text) => console.log(text))
    .catch(() => process.exit(1));
`;

interface PageReport {
  opened: number;
  failed: number;
  /** Pages left aside, because it took too long. */
  skipped: number;
}

/** What can be imported or exported alone. */
export const FILE_KINDS = ["product", "page", "customer"] as const;
export type FileKind = (typeof FILE_KINDS)[number];

interface StoreState {
  products: number;
  operators: number;
}

/** The containers of a store, as `compose.yaml` describes them. */
export class Stack {
  readonly #env: EnvFile;
  readonly #runner: Runner;
  readonly #patience: number;

  /**
   * @param env The `.env` of the store.
   * @param runner Runs Docker.
   * @param patience How long an app may take to answer, in milliseconds.
   */
  constructor(env: EnvFile, runner: Runner, patience = 180_000) {
    this.#env = env;
    this.#runner = runner;
    this.#patience = patience;
  }

  /** Whether the images are built elsewhere, and only downloaded here. */
  get isFromRegistry(): boolean {
    return this.#env.get("IMAGE_PREFIX")?.includes("/") ?? false;
  }

  /** Get the images of the release: from the registry when there is one, or by building them. */
  async prepare(): Promise<void> {
    await this.#compose(["--profile", "backup", this.isFromRegistry ? "pull" : "build", ...IMAGES]);
  }

  /**
   * Update the database, then start or update everything. A tool that was turned off stops.
   *
   * @param answers What a new store starts with. What the database has already stays as it is.
   * @throws {CommandError} If a part does not start or does not answer.
   */
  async start(answers?: FirstAnswers): Promise<void> {
    await this.#compose(["up", "--detach", "--remove-orphans"], {
      ...(answers && { env: { SETUP_ANSWERS: JSON.stringify(answers) } }),
    });
    await this.#stopTools();
    const deadline = Date.now() + this.#patience;
    while (!(await this.#isHealthy())) {
      if (Date.now() > deadline) throw new CommandError("The store does not answer.");
      await sleep(Math.min(2000, this.#patience));
    }
  }

  /**
   * Open the most visited pages, which a new container has not kept yet, and empty the cache in
   * front of the store.
   *
   * @returns How many pages were opened.
   * @throws {CommandError} If the storefront refuses, or does not answer in time.
   */
  async openPages(): Promise<PageReport> {
    const command = ["exec", "-T", "storefront", "node", "-e", OPEN_PAGES];
    const text = await this.#compose(command, { capture: true });
    try {
      return JSON.parse(text) as PageReport;
    } catch {
      throw new CommandError("The storefront gave no report.");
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

  /** @returns The folders of the modules that are turned on, and of the theme in use. */
  async used(): Promise<string[]> {
    return (await this.#backup(["used"], { capture: true })).split("\n");
  }

  /** @returns Whether this server already keeps data of the store. */
  async hasData(): Promise<boolean> {
    return (await this.#volumes()).length > 0;
  }

  /**
   * Write the database, and the uploaded files if asked, to a file.
   *
   * @param file The file.
   * @param withUploads Whether the uploaded files go too.
   */
  async export(file: string, withUploads: boolean): Promise<void> {
    await this.#backup(["export", withUploads ? "all" : "database"], { output: file });
  }

  /** @param file Receives the themes and the modules of the last nightly backup. */
  async exportCode(file: string): Promise<void> {
    await this.#backup(["code"], { output: file });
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
    if (names.length > 0) await this.#runner.run(["docker", "volume", "rm", ...names]);
  }

  /** @param email The operator. @param password Their password, which only this call sees. */
  async createOperator(email: string, password: string): Promise<void> {
    await this.script("operator", [], { OPERATOR_EMAIL: email, OPERATOR_PASSWORD: password });
  }

  /**
   * Run a script of the backend.
   *
   * @param name Its name, in `apps/core/src/scripts/`.
   * @param args What it reads.
   * @param variables Given to it by their names only, because every user of the server can read the
   *   arguments of a program. `RELEASE` chooses the image that runs.
   * @throws {CommandError} If it fails.
   */
  async script(
    name: string,
    args: readonly string[],
    variables: Readonly<Record<string, string>> = {},
  ): Promise<void> {
    const names = Object.keys(variables).flatMap((variable) => ["-e", variable]);
    const command = ["medusa", "exec", `./src/scripts/${name}.js`, ...args];
    await this.#compose(["run", "--rm", "-T", ...names, "migrate", ...command], {
      env: variables,
    });
  }

  /**
   * @param archive A file of products, pages and customers, with its pictures.
   * @param name Its name.
   * @param kind What to take of it; everything by default.
   */
  async importFile(archive: string, name: string, kind?: FileKind): Promise<void> {
    await this.#shell(IMPORT, [name, kind ?? ""], { input: archive });
  }

  /**
   * @param archive Receives the products, the pages and the customers.
   * @param name Their file.
   * @param kind What to write; everything by default.
   */
  async exportFile(archive: string, name: string, kind?: FileKind): Promise<void> {
    await this.#shell(EXPORT, [name, kind ?? ""], { output: archive });
  }

  /** @param releases The releases to keep. Delete the images of the others. */
  async forgetImages(releases: readonly string[]): Promise<void> {
    const prefix = this.#env.get("IMAGE_PREFIX") ?? "store";
    for (const image of IMAGES) {
      const list = ["docker", "image", "ls", "--format", "{{.Tag}}", `${prefix}-${image}`] as const;
      const tags = (await this.#runner.run(list, { capture: true })).split("\n");
      for (const tag of tags.filter((name) => name && name !== "<none>")) {
        if (releases.includes(tag)) continue;
        // Another store of this server may still run it: Docker then refuses, and that is fine.
        await this.#runner
          .run(["docker", "image", "rm", `${prefix}-${image}:${tag}`], { capture: true })
          .catch(() => undefined);
      }
    }
  }

  /** Remove the tools that are turned off: Compose leaves them running. Their data stays. */
  async #stopTools(): Promise<void> {
    const chosen = listOf(this.#env.get("COMPOSE_PROFILES"));
    const off = Object.entries(TOOLS).flatMap(([profile, service]) =>
      chosen.includes(profile) ? [] : [service],
    );
    if (off.length > 0) await this.#compose(["--profile", "*", "rm", "--stop", "--force", ...off]);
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
    return this.#env.get("COMPOSE_PROJECT_NAME") ?? "store";
  }

  /** @returns The volumes of this store. */
  async #volumes(): Promise<string[]> {
    const label = `label=com.docker.compose.project=${this.#project}`;
    const text = await this.#runner.run(["docker", "volume", "ls", "--quiet", "--filter", label], {
      capture: true,
    });
    return text.split("\n").filter((name) => name && !name.endsWith("_caddy"));
  }

  #shell(script: string, args: string[], options: RunOptions): Promise<string> {
    const command = ["migrate", "sh", "-c", script, "sh", ...args];
    return this.#compose(["run", "--rm", "-T", ...command], options);
  }

  #backup(args: string[], options: RunOptions): Promise<string> {
    return this.#compose(["run", "--rm", "-T", "backup", ...args], options);
  }

  #compose(args: string[], options: RunOptions = {}): Promise<string> {
    // Compose prefers the environment to `.env`, which must be what counts here.
    return this.#runner.run(["docker", "compose", ...args], {
      ...options,
      without: this.#env.names(),
    });
  }
}
