#!/usr/bin/env node
import { parseArgs } from "node:util";
import { CommandError } from "./env-file.js";
import { EnvironmentPrompter, type Prompter, TerminalPrompter } from "./prompter.js";
import { ProcessRunner } from "./runner.js";
import { setup } from "./setup.js";
import { Store } from "./store.js";

const USAGE = `Usage, from the folder of the store:
  moduler setup              write .env, with random secrets
  moduler deploy             start the store, change its settings or create a new one
  moduler update [commit]    move to the last version, and come back if it does not answer
  moduler backup             save .env and the data in .store/backups
  moduler restore <name>     put back a folder of .store/backups, or "latest" for the nightly backup

  --no-questions             take the answers from environment variables`;

/** Write `.env`, and say what was added. */
function runSetup(root: string): void {
  const { isNew, added } = setup(root);
  if (isNew) console.log("Created .env with random secrets.");
  else console.log(added.length > 0 ? `Added to .env: ${added.join(", ")}` : ".env is complete.");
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

/** Run the command of the arguments. */
async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { "no-questions": { type: "boolean" }, help: { type: "boolean" } },
  });
  const [command, argument] = positionals;
  const root = process.cwd();
  // Without a terminal, a question would wait for ever.
  const isSilent = values["no-questions"] || !process.stdin.isTTY;
  const prompter = isSilent ? new EnvironmentPrompter(process.env) : new TerminalPrompter();
  const log = (line: string) => console.log(line);
  const store = new Store(
    root,
    new ProcessRunner(root),
    prompter,
    isSilent ? process.env : {},
    log,
  );
  if (command === "setup") return runSetup(root);
  if (command === "deploy") return deploy(store, prompter);
  if (command === "update") return store.update(argument);
  if (command === "backup") return store.backup();
  if (command === "restore" && argument) return store.restore(argument);
  console.log(USAGE);
  if (!values.help) process.exitCode = 64;
}

main().catch((error: unknown) => {
  // A message is enough for what the operator can fix; the rest is a defect to report.
  console.error(error instanceof CommandError ? `\n${error.message}` : error);
  process.exitCode = 1;
});
