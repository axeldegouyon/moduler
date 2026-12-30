import { resolve } from "node:path";
import concurrently, { type ConcurrentlyCommandInput } from "concurrently";
import { CommandError } from "./errors.ts";
import { runApps, type Running, stopApps } from "./server/local-apps.ts";

// The programs behind `npm run dev`, `npm start` and `npm stop`, on the computer of a developer. A
// server has `./moduler deploy` instead.
const APPS = ["core", "storefront"] as const;
const inApps = (script: string): ConcurrentlyCommandInput[] =>
  APPS.map((name) => ({ name, command: `npm run ${script} -w ${name}` }));
const STEPS: Readonly<Record<string, ConcurrentlyCommandInput[][]>> = {
  // Next builds its pages as they are opened. The admin has to be there before the backend starts.
  dev: [[{ name: "admin", command: "npm run build -w admin" }], inApps("dev")],
  start: [[{ name: "build", command: "npm run build -w admin -w storefront" }], inApps("start")],
};

/** @param programs What runs side by side. One that ends stops the others. @returns It. */
function run(programs: ConcurrentlyCommandInput[]): Running {
  const { commands, result } = concurrently(programs, { killOthersOn: ["success", "failure"] });
  return {
    ended: result.then(
      () => true,
      () => false,
    ),
    stop: () => commands.forEach((command) => command.kill()),
  };
}

const root = resolve(import.meta.dirname, "../..");
const log = (line: string) => console.log(line);
const [action = ""] = process.argv.slice(2);
try {
  if (action === "stop") await stopApps(root, log);
  else {
    const steps = STEPS[action]!.map((programs) => () => run(programs));
    if (!(await runApps(root, steps))) process.exitCode = 1;
  }
} catch (error) {
  console.error(error instanceof CommandError ? error.message : error);
  process.exitCode = 1;
}
