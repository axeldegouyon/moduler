import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { EXAMPLE } from "./archive.ts";
import { EnvFile } from "./env-file.ts";
import { isModule, prefixOf } from "./package-names.ts";
import { foldersOf } from "./packages.ts";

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

/**
 * Give the containers the variables of the themes and of the modules, and no other one of `.env`.
 *
 * @param root The folder of the store.
 * @param env Its `.env`.
 */
export function writePackageEnv(root: string, env: EnvFile): void {
  mkdirSync(join(root, ".store"), { recursive: true, mode: 0o700 });
  const [modules, themes] = [new EnvFile(""), new EnvFile("")];
  for (const folder of foldersOf(root)) {
    for (const name of variablesOf(root, folder).keys()) {
      const value = env.get(name);
      if (value !== undefined) (isModule(folder) ? modules : themes).set(name, value);
    }
  }
  modules.save(join(root, ".store/modules.env"));
  themes.save(join(root, ".store/themes.env"));
}
