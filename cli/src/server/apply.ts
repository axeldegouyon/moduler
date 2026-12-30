import { Applier } from "./applier.ts";
import { alone } from "./lock.ts";
import { Packages } from "../packages/packages.ts";
import { EnvironmentPrompter } from "../prompts/prompter.ts";
import { ProcessRunner, type Runner } from "./runner.ts";
import { readKeys } from "../packages/signature.ts";
import { readEnv } from "../store/store-env.ts";
import { Store } from "../store/store.ts";

interface ApplyOptions {
  runner?: Runner;
  /** Whether packages that npm did not sign are accepted. */
  isUnsignedAllowed?: boolean;
}

/**
 * @param root The folder of the store.
 * @param options What it runs with.
 * @returns What does the requests of the admin.
 */
export function createApplier(root: string, options: ApplyOptions = {}): Applier {
  const { runner = new ProcessRunner(root), isUnsignedAllowed = false } = options;
  const keys = isUnsignedAllowed ? undefined : readKeys;
  const packagesWith = (log: (line: string) => void) => new Packages(root, runner, log, keys);
  const silent = packagesWith(() => undefined);
  return new Applier(root, {
    search: () => silent.search(),
    catalog: (known) => silent.catalog(known),
    change: (tasks, change, log) =>
      new Store(root, runner, new EnvironmentPrompter({}), log).change(tasks, {
        ...{ packages: packagesWith(log), ...change },
      }),
    nightAt: () => hourAfter(readEnv(root)?.get("BACKUP_AT") || "02:30"),
  });
}

/**
 * Do what the admin asks for. It waits for the end of a command that works on the store: an owner
 * who asked for a change does not have to ask again.
 *
 * @param root The folder of the store.
 * @param options What it runs with.
 */
export async function applyRequests(root: string, options?: ApplyOptions): Promise<void> {
  await alone(root, () => createApplier(root, options).run(), true);
}

/** @param time A time such as `02:30`, at which the backup starts. @returns An hour later. */
function hourAfter(time: string): string {
  const [hours, minutes] = time.split(":");
  return `${(Number(hours) + 1) % 24}:${minutes}`;
}
