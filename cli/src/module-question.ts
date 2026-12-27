import type { CatalogEntry, Packages } from "./packages.ts";
import { FAMILIES, familyOf, isModule, NO_MODULE, shortName } from "./package-names.ts";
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
 * @returns The names of the modules; none when npm does not answer.
 */
export async function askModules(
  prompter: Prompter,
  packages: Pick<Packages, "search">,
  log: (line: string) => void,
  withSandboxes = false,
): Promise<string[]> {
  if (!prompter.isInteractive) {
    return listOf(await prompter.text({ name: NAME, label: LABEL, isOptional: true }));
  }
  let found: CatalogEntry[];
  try {
    log("Looking for the modules");
    found = await packages.search();
  } catch {
    log("npm did not give the list of modules: install them later, with ./moduler add.");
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
      ...modules.map(({ name, description }) => [
        shortName(name),
        `${shortName(name).padEnd(30)} ${description}`.trimEnd(),
      ]),
    ]) as Record<string, string>;
    const question = { name: NAME, label, options, current: NO_MODULE };
    const answers = isSingle ? [await prompter.choice(question)] : await prompter.choices(question);
    chosen.push(...answers.filter((answer) => answer !== NO_MODULE));
  }
  return chosen;
}
