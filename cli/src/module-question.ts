import type { CatalogEntry, Packages } from "./packages.ts";
import { FAMILIES, familyOf, isModule, NO_MODULE, packageOf } from "./package-names.ts";
import { listOf, type Prompter } from "./prompter.ts";

const NAME = "MODULER_MODULES";
const LABEL = "Modules to install (the admin turns them on; others can come later)";

/** @param entry A module. @returns Whether it stands for a real service. */
const isSandbox = ({ name }: CatalogEntry) => name.endsWith("-sandbox");

/**
 * Ask which official modules a new store starts with, one family after the other.
 *
 * @param prompter Who answers.
 * @param packages The packages of the store.
 * @param log Tells the operator what happens.
 * @param withSandboxes Whether those that stand for a real service are shown too.
 * @returns The full names of the modules; none when npm does not answer.
 * @throws {CommandError} If the environment names something else than modules.
 */
export async function askModules(
  prompter: Prompter,
  packages: Pick<Packages, "search">,
  log: (line: string) => void,
  withSandboxes = false,
): Promise<string[]> {
  if (!prompter.isInteractive) {
    const answer = await prompter.text({ name: NAME, label: LABEL, isOptional: true });
    return listOf(answer).map((name) => packageOf("module", name));
  }
  let found: CatalogEntry[];
  try {
    log("Looking for the modules");
    found = await packages.search();
  } catch {
    log("npm did not give the list of modules: install them later, with ./moduler add --module.");
    return [];
  }
  const available = found
    .filter(({ folder, state, latest }) => isModule(folder) && state === "available" && latest)
    .filter((entry) => withSandboxes || !isSandbox(entry));
  if (available.length > 0) log(LABEL);
  const chosen: string[] = [];
  for (const [family, { label, isSingle }] of Object.entries(FAMILIES)) {
    const modules = available.filter(({ folder }) => familyOf(folder) === family);
    if (modules.length === 0) continue;
    const options = Object.fromEntries([
      [NO_MODULE, "None"],
      ...modules.map(({ folder, description }) => {
        const name = folder.split("/").at(-1)!;
        return [name, `${name.padEnd(24)} ${description}`.trimEnd()];
      }),
    ]) as Record<string, string>;
    const question = { name: NAME, label, options, current: NO_MODULE };
    const answers = isSingle ? [await prompter.choice(question)] : await prompter.choices(question);
    const names = answers.filter((answer) => answer !== NO_MODULE);
    chosen.push(...names.map((name) => packageOf("module", name)));
  }
  return chosen;
}
