import { setTimeout as sleep } from "node:timers/promises";
import { type ContentFile, REFUSED, type StoreCommand, variablesFor } from "./backend.ts";
import { type EnvFile } from "../store/env-file.ts";
import { CommandError } from "../errors.ts";
import { ENV_FILE } from "../store/paths.ts";
import { listOf } from "../prompts/prompter.ts";
import type { Runner, RunOptions } from "./runner.ts";

/** Where the files of an import and of an export are, in a container. */
const DATA_FOLDER = "/tmp/data";
const PROGRAM = "node src/main.ts";
/**
 * The files travel as an archive, because the user of the container could not read those of the
 * server, nor write there.
 */
const IMPORT = `mkdir ${DATA_FOLDER} && tar -x -C ${DATA_FOLDER} && exec ${PROGRAM} command`;
/** The messages go aside: the archive is what this writes. */
const EXPORT = `mkdir ${DATA_FOLDER} && ${PROGRAM} command >&2 && cd ${DATA_FOLDER} && tar -c *`;

/** The parts of the store itself, apart from its data and its tools. */
const APPS = ["core", "worker", "storefront"] as const;
const IMAGES = ["core", "storefront", "backup"] as const;
export type Image = (typeof IMAGES)[number];
/** What Compose is asked to do, among its flags. */
const TASKS: readonly string[] = ["build", "pull", "up", "ps", "run", "exec", "rm", "logs"];
/** The service of each tool that `COMPOSE_PROFILES` turns on. */
const TOOLS = { monitoring: "gatus", backup: "backup" } as const;
/** Folder of the uploaded files in the image of the core. */
const UPLOADS = "/app/apps/core/static";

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
   * @param env The variables of the store.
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

  /**
   * Get the images of the release: from the registry when there is one, or by building them.
   *
   * @param images Those to get; all of them by default.
   */
  async prepare(images: readonly Image[] = IMAGES): Promise<void> {
    await this.#compose(["--profile", "backup", this.isFromRegistry ? "pull" : "build", ...images]);
  }

  /**
   * Update the database, then start or update everything. A tool that was turned off stops.
   *
   * @throws {CommandError} If a part does not start or does not answer.
   */
  async start(): Promise<void> {
    try {
      await this.#compose(["up", "--detach", "--remove-orphans"]);
      await this.#stopTools();
      const deadline = Date.now() + this.#patience;
      while (!(await this.#isHealthy())) {
        if (Date.now() > deadline) throw new CommandError("The store does not answer.");
        await sleep(Math.min(2000, this.#patience));
      }
    } catch (error) {
      // The containers say why, and the version before takes their place next.
      await this.#compose(["logs", "--tail", "20", "prepare", ...APPS]).catch(() => undefined);
      throw error;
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
   * Write a backup: a .zip file that starts with the files of an archive, then has the database,
   * and the uploaded files if asked.
   *
   * @param file The backup.
   * @param first The archive.
   * @param withUploads Whether the uploaded files go too.
   */
  async export(file: string, first: string, withUploads: boolean): Promise<void> {
    await this.#backup(["export", withUploads ? "all" : "database"], {
      ...{ input: first, output: file },
    });
  }

  /** Send a backup off this server now, as every night. */
  async backupOutside(): Promise<void> {
    await this.#backup(["now"], {});
  }

  /** @param file Receives the themes and the modules of the last backup off this server. */
  async exportCode(file: string): Promise<void> {
    await this.#backup(["code"], { output: file });
  }

  /**
   * Replace the database: all of it, or nothing. The apps must be stopped.
   *
   * @param source A file of {@link export}, or null for the last backup off this server.
   * @param uploads Receives the uploaded files of the backup, for {@link importUploads}.
   */
  async importDatabase(source: string | null, uploads: string): Promise<void> {
    await this.#backup(source ? ["import"] : ["import", "latest"], {
      ...(source && { input: source }),
      output: uploads,
    });
  }

  /**
   * Put back uploaded files, and forget what Redis keeps: the answers are about the data before.
   *
   * @param uploads The archive of {@link importDatabase}.
   */
  async importUploads(uploads: string): Promise<void> {
    const extract = ["--entrypoint", "tar", "prepare", "x", "-C", UPLOADS];
    await this.#run(["--no-deps", ...extract], { input: uploads });
    await this.#compose(["rm", "--stop", "--force", "redis"]);
    const volume = `${this.#env.get("COMPOSE_PROJECT_NAME") ?? "store"}_redis`;
    if ((await this.#volumes()).includes(volume)) {
      await this.#runner.run(["docker", "volume", "rm", volume]);
    }
  }

  /** @param email The operator. @param password Their password, which only this call sees. */
  async createOperator(email: string, password: string): Promise<void> {
    await this.#script([...PROGRAM.split(" "), "operator"], {
      OPERATOR_EMAIL: email,
      OPERATOR_PASSWORD: password,
    });
  }

  /**
   * Ask the backend for something.
   *
   * @param command What to do.
   * @param variables Other variables for it. `RELEASE` chooses the image that runs.
   * @throws {CommandError} If the store refuses.
   */
  async command(
    command: StoreCommand,
    variables: Readonly<Record<string, string>> = {},
  ): Promise<void> {
    await this.#script([...PROGRAM.split(" "), "command"], {
      ...variables,
      ...variablesFor(command),
    });
  }

  /** @param archive The files of content, with their pictures. @param files Where they are in it. */
  async importFiles(archive: string, files: readonly ContentFile[]): Promise<void> {
    const variables = variablesFor({ action: "import", files: files.map(inContainer) });
    await this.#script(["sh", "-c", IMPORT], variables, { input: archive });
  }

  /** @param archive Receives the files of content. @param files Where they go in it. */
  async exportFiles(archive: string, files: readonly ContentFile[]): Promise<void> {
    const variables = variablesFor({ action: "export", files: files.map(inContainer) });
    await this.#script(["sh", "-c", EXPORT], variables, { output: archive });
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

  /** @returns The volumes of this store. The certificates of Caddy are no data of it. */
  async #volumes(): Promise<string[]> {
    const project = this.#env.get("COMPOSE_PROJECT_NAME") ?? "store";
    const label = `label=com.docker.compose.project=${project}`;
    const text = await this.#runner.run(["docker", "volume", "ls", "--quiet", "--filter", label], {
      capture: true,
    });
    return text.split("\n").filter((name) => name && !name.endsWith("_caddy"));
  }

  /**
   * Run a program in a container of the backend.
   *
   * @param command The program.
   * @param variables Given to it by their names only, because every user of the server can read the
   *   arguments of a program.
   * @param options Its input and its output.
   */
  async #script(
    command: readonly string[],
    variables: Readonly<Record<string, string>>,
    options: RunOptions = {},
  ): Promise<void> {
    const names = Object.keys(variables).flatMap((variable) => ["-e", variable]);
    await this.#run([...names, "prepare", ...command], {
      ...options,
      env: variables,
      failure: REFUSED,
    });
  }

  #backup(args: string[], options: RunOptions): Promise<string> {
    return this.#run(["backup", ...args], options);
  }

  /** Run a container for one task. Only the task speaks: Compose says nothing of the containers. */
  #run(args: string[], options: RunOptions): Promise<string> {
    return this.#compose(["run", "--rm", "-T", ...args], {
      ...options,
      env: { ...options.env, COMPOSE_PROGRESS: "quiet" },
    });
  }

  #compose(args: string[], options: RunOptions = {}): Promise<string> {
    const task = args.find((arg) => TASKS.includes(arg));
    // Compose prefers the environment to the file, which must be what counts here.
    return this.#runner.run(["docker", "compose", "--env-file", ENV_FILE, ...args], {
      failure: `"docker compose ${task}" failed.`,
      ...options,
      without: this.#env.names(),
    });
  }
}

/** @param file A file of content. @returns It, where the container has it. */
const inContainer = ({ type, path }: ContentFile): ContentFile => ({
  type,
  path: `${DATA_FOLDER}/${path}`,
});
