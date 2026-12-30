import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { EXAMPLE } from "./archive.ts";
import { EnvFile } from "../store/env-file.ts";
import { CommandError } from "../errors.ts";
import { familyOf, isModule, prefixOf } from "./package-names.ts";
import { foldersOf } from "./packages.ts";
import { stateFolder } from "../store/paths.ts";

/**
 * Read the variables that a theme or a module needs: those of its `.env.example` that start with
 * its own name. The others are not its own, so they are ignored.
 *
 * @param root The folder of the store.
 * @param folder The theme or the module.
 * @returns The variables, with the values that they start with.
 */
export function variablesOf(root: string, folder: string): Map<string, string> {
  const file = join(root, folder, EXAMPLE);
  if (!existsSync(file)) return new Map();
  const example = new EnvFile(readFileSync(file, "utf8"));
  const own = [...example.defined()].filter((name) => name.startsWith(prefixOf(folder)));
  return new Map(own.map((name) => [name, example.get(name) ?? ""]));
}

/** What a CDN says of its visitors, in the file of its module. */
const VISITORS = "visitors.json";
const NETWORK = /^[\da-f.:]+\/\d{1,3}$/i;
const HEADER = /^[\w-]+$/;
const USUAL_HEADER = "X-Forwarded-For";

/**
 * Read how to know the address of a visitor who comes through a CDN: its module says which header
 * holds it, and from which networks this header is true.
 *
 * @param root The folder of the store.
 * @returns The variables of the web server; none when the store has no module of a CDN.
 * @throws {CommandError} If the file of the module is not valid. It goes in a configuration, where
 *   anything else could change more than this.
 */
export function visitorsOf(root: string): EnvFile {
  const said = foldersOf(root)
    .filter((folder) => isModule(folder) && familyOf(folder) === "cdn")
    .map((folder) => join(root, folder, VISITORS))
    .filter((file) => existsSync(file))
    .map(readVisitors);
  const variables = new EnvFile("");
  if (said.length === 0) return variables;
  // A header of its own comes first: the usual one can hold several addresses.
  const [usual, own] = [true, false].map((isUsual) =>
    said.map(({ header }) => header).filter((header) => (header === USUAL_HEADER) === isUsual),
  );
  variables.set("VISITORS_HEADER", [...new Set([...own!, ...usual!])].join(" "));
  variables.set("VISITORS_NETWORKS", [...new Set(said.flatMap((one) => one.networks))].join(" "));
  return variables;
}

/** @param file What a CDN says. @returns It. @throws {CommandError} If it is not valid. */
function readVisitors(file: string): { header: string; networks: string[] } {
  try {
    const { header = USUAL_HEADER, networks } = JSON.parse(readFileSync(file, "utf8")) as {
      header?: string;
      networks: string[];
    };
    if (HEADER.test(header) && networks.every((one) => NETWORK.test(one))) {
      return { header, networks };
    }
  } catch {
    // Said below.
  }
  throw new CommandError(`${file} does not hold the header and the networks of a CDN.`);
}

/**
 * Give the containers the variables of the themes and of the modules, and no other one of the store.
 * The web server has what the module of a CDN says.
 *
 * @param root The folder of the store.
 * @param env Its variables.
 */
export function writePackageEnv(root: string, env: EnvFile): void {
  const [modules, themes] = [new EnvFile(""), new EnvFile("")];
  for (const folder of foldersOf(root)) {
    for (const name of variablesOf(root, folder).keys()) {
      const value = env.get(name);
      if (value !== undefined) (isModule(folder) ? modules : themes).set(name, value);
    }
  }
  const folder = stateFolder(root);
  modules.save(join(folder, "modules.env"));
  themes.save(join(folder, "themes.env"));
  visitorsOf(root).save(join(folder, "visitors.env"));
}
