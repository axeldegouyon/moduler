import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { EnvFile } from "./env-file.ts";
import { variablesOf } from "../packages/package-env.ts";
import { foldersOf } from "../packages/packages.ts";
import { ENV_FILE } from "./paths.ts";

/** What `.env.example` says of a secret that the store creates itself. */
const RANDOM = "<random>";

/** @param value What an example says. @returns The value that a store starts with. */
const firstValue = (value: string) => (value === RANDOM ? randomBytes(32).toString("hex") : value);

/** @param root The folder of the store. @returns What `.env.example` holds. */
function readExample(root: string): EnvFile {
  return new EnvFile(readFileSync(join(root, ".env.example"), "utf8"));
}

/** @param root The folder of the store. @returns Its variables, or null when it has no file for them. */
export function readEnv(root: string): EnvFile | null {
  const path = join(root, ENV_FILE);
  return existsSync(path) ? new EnvFile(readFileSync(path, "utf8")) : null;
}

/** @param root The folder of the store. @returns Its first variables, with new random secrets. */
export function newEnv(root: string): EnvFile {
  const env = readExample(root);
  for (const name of env.defined()) {
    const value = env.get(name) ?? "";
    if (value === RANDOM) env.set(name, firstValue(value));
  }
  addMissing(root, env);
  return env;
}

/**
 * Give a store the variables that it misses: its own, and those of its themes and its modules.
 *
 * @param root The folder of the store.
 * @param env Its variables, which are not saved.
 * @returns The names of the variables that were added.
 */
export function addMissing(root: string, env: EnvFile): string[] {
  const example = readExample(root);
  const wanted = new Map([
    ...[...example.defined()].map((name) => [name, example.get(name) ?? ""] as const),
    ...foldersOf(root).flatMap((folder) => [...variablesOf(root, folder)]),
  ]);
  const known = env.names();
  const added = [...wanted].filter(([name]) => !known.has(name));
  for (const [name, value] of added) env.set(name, firstValue(value));
  return added.map(([name]) => name);
}

/** @param root The folder of the store. @param env Its variables, to save. */
export function saveEnv(root: string, env: EnvFile): void {
  env.save(join(root, ENV_FILE));
}

/**
 * Give `local/.env` the variables that it misses.
 *
 * @param root The folder of the store.
 * @returns Their names; none without this file, which `./moduler setup --store` writes.
 */
export function completeEnv(root: string): string[] {
  const env = readEnv(root);
  const added = env ? addMissing(root, env) : [];
  if (env && added.length > 0) saveEnv(root, env);
  return added;
}

/**
 * Take variables out of `local/.env`, with their values.
 *
 * @param root The folder of the store.
 * @param names The variables.
 */
export function forgetVariables(root: string, names: Iterable<string>): void {
  const env = readEnv(root);
  if (!env) return;
  for (const name of names) env.remove(name);
  saveEnv(root, env);
}
