import { existsSync } from "node:fs";
import { join } from "node:path";
import { CommandError, type EnvFile } from "./env-file.ts";
import { askModules } from "./module-question.ts";
import { FIRST_THEME, folderOf, fullName, isModule } from "./package-names.ts";
import type { Packages } from "./packages.ts";
import { ENV_FILE } from "./paths.ts";
import type { Prompter } from "./prompter.ts";
import { Questions } from "./questions.ts";
import type { Runner } from "./runner.ts";
import { Stack } from "./stack.ts";
import { addMissing, completeEnv, newEnv, readEnv, saveEnv } from "./store-env.ts";

interface Dependencies {
  root: string;
  runner: Runner;
  prompter: Prompter;
  packages: Pick<Packages, "search" | "list" | "hasTheme" | "change">;
  /** Whether the applications run in this folder, on the computer of a developer. */
  isDeveloper: boolean;
  /** The environment when nobody is asked: its variables of `.env.example` replace those of the store. */
  variables: Readonly<Record<string, string | undefined>>;
  log: (line: string) => void;
}

/** Asks what a store needs, and writes `local/.env`. */
export class StoreSetup {
  readonly #deps: Dependencies;

  /** @param deps The store, and who answers. */
  constructor(deps: Dependencies) {
    this.#deps = deps;
  }

  /**
   * Ask everything about a new store, or what to change in one that runs. Nothing is written before
   * the last answer.
   *
   * @throws {CommandError} If the variables of a store that has data are lost, or npm refuses a
   *   module.
   */
  async run(): Promise<void> {
    const { root, runner, prompter, isDeveloper, log } = this.#deps;
    const known = readEnv(root);
    const env = known ?? newEnv(root);
    const isDeployed = !isDeveloper && (await new Stack(env, runner).hasData());
    if (isDeployed && !known) {
      throw new CommandError(
        `This server keeps the data of a store, but its ${ENV_FILE} is missing. Put it back, restore a backup with ./moduler restore, or choose another COMPOSE_PROJECT_NAME.`,
      );
    }
    addMissing(root, env);
    const questions = new Questions(env, prompter);
    if (isDeployed && prompter.isInteractive) await this.#menu(questions);
    else await this.#everything(questions, isDeployed);
    this.#takeVariables(env);
    const modules = isDeployed ? [] : await this.#askModules(env);
    saveEnv(root, env);
    log(`The answers are in ${ENV_FILE}, with the secrets of the store.`);
    await this.#install(modules);
    if (isDeveloper) return log('Next: "npm run services", "npm run migrate", "npm run dev".');
    log(`Keep a copy of ${ENV_FILE} off this server: without it, nobody can read the backups.`);
    log("Next: ./moduler deploy");
  }

  /** @param questions The questions of a new store. @param isDeployed Whether it runs already. */
  async #everything(questions: Questions, isDeployed: boolean): Promise<void> {
    // The admin has it, once the store runs.
    if (!isDeployed) await questions.identity();
    if (this.#deps.isDeveloper) return;
    await questions.addresses();
    await questions.database();
    await questions.tools();
    await questions.cdn();
  }

  /** @param questions The questions of a store that runs, of which the operator chooses some. */
  async #menu(questions: Questions): Promise<void> {
    const sections: Record<string, [label: string, ask: () => Promise<void>]> = {
      done: ["Nothing more", async () => undefined],
      addresses: ["Domains", () => questions.addresses()],
      tools: ["Tools next to the store, backups off this server", () => questions.tools()],
      cdn: ["CDN, in front of the store", () => questions.cdn()],
      other: ["Another variable", () => questions.other()],
    };
    const options = Object.fromEntries(
      Object.entries(sections).map(([key, [label]]) => [key, label]),
    );
    for (let section = ""; section !== "done";) {
      section = await this.#deps.prompter.choice({
        name: "MODULER_SECTION",
        label: "What do you want to change?",
        options,
        current: "done",
      });
      await sections[section]![1]();
    }
  }

  /** @param env Takes the variables of the environment that a store has. */
  #takeVariables(env: EnvFile): void {
    for (const name of env.names()) {
      const value = this.#deps.variables[name];
      if (value !== undefined && value !== (env.get(name) ?? "")) env.set(name, value);
    }
  }

  /** @returns The modules that a new store starts with. */
  async #askModules(env: EnvFile): Promise<string[]> {
    const { prompter, packages, log, isDeveloper } = this.#deps;
    const isAsked = packages.list().every(({ folder }) => !isModule(folder));
    // The images of a registry have the modules of the repository.
    if (!isAsked || env.get("IMAGE_PREFIX")?.includes("/")) return [];
    return askModules(prompter, packages, log, isDeveloper);
  }

  /** @param modules What to install; a store without any theme gets the first one too. */
  async #install(modules: readonly string[]): Promise<void> {
    const { root, runner, packages, isDeveloper, log } = this.#deps;
    const names = packages.hasTheme() ? modules : [FIRST_THEME, ...modules];
    const missing = names.filter((name) => !existsSync(join(root, folderOf(fullName(name)))));
    if (missing.length === 0) return;
    await packages.change(missing.map((source) => ({ action: "install", source })));
    if (isDeveloper) await runner.run(["npm", "install", "--no-audit", "--no-fund"]);
    const added = completeEnv(root);
    if (added.length > 0) {
      log(`Added to ${ENV_FILE}: ${added.join(", ")}. Fill in those that are empty.`);
    }
  }
}
