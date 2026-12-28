import { spawn } from "node:child_process";
import { closeSync, openSync } from "node:fs";
import { CommandError } from "./env-file.ts";

/** What to do when a program is missing. */
const HELP = "On a server, ./moduler setup --server installs what is missing.";

export interface RunOptions {
  /** Variables the program receives, beside those of this process. */
  env?: Readonly<Record<string, string>>;
  /** Variables of this process that the program must not see. */
  without?: Iterable<string>;
  /** A file the program reads as its input. */
  input?: string;
  /** A file that receives what the program writes. */
  output?: string;
  /** Returns what the program writes, instead of showing it. */
  capture?: boolean;
  /** What to say when it fails, if the program says why better than its name does. */
  failure?: string;
}

/** Port to the programs of the server: Docker, Git and npm. */
export interface Runner {
  /**
   * @param command The program and its arguments. No shell reads them.
   * @param options Its environment, its input and its output.
   * @returns What it writes, when it is captured.
   * @throws {CommandError} If it fails or is not installed.
   */
  run(command: readonly [string, ...string[]], options?: RunOptions): Promise<string>;
}

/** Runs the programs in the folder of the store. */
export class ProcessRunner implements Runner {
  readonly #root: string;

  /** @param root The folder of the store. */
  constructor(root: string) {
    this.#root = root;
  }

  /** @inheritdoc */
  async run([program, ...args]: readonly [string, ...string[]], options: RunOptions = {}) {
    const env: NodeJS.ProcessEnv = { ...process.env };
    for (const name of options.without ?? []) delete env[name];
    Object.assign(env, options.env);
    const input = options.input ? openSync(options.input, "r") : "inherit";
    // What a program writes to a backup is private.
    const output = options.output ? openSync(options.output, "w", 0o600) : undefined;
    try {
      return await new Promise<string>((resolve, reject) => {
        const child = spawn(program, args, {
          cwd: this.#root,
          env,
          stdio: [input, output ?? (options.capture ? "pipe" : "inherit"), "inherit"],
        });
        let text = "";
        child.stdout?.setEncoding("utf8").on("data", (chunk: string) => (text += chunk));
        child.once("error", () => reject(new CommandError(`${program} cannot run. ${HELP}`)));
        child.once("close", (code) => {
          if (code === 0) resolve(text.trim());
          else {
            const failure = `"${program} ${args.slice(0, 3).join(" ")}" failed.`;
            reject(new CommandError(options.failure ?? failure));
          }
        });
      });
    } finally {
      if (typeof input === "number") closeSync(input);
      if (output !== undefined) closeSync(output);
    }
  }
}
