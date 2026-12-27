import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { EnvFile } from "./env-file.ts";
import { variablesOf } from "./package-env.ts";
import { foldersOf } from "./packages.ts";

/** What `.env.example` says of a secret that the store creates itself. */
const RANDOM = "<random>";

/** @param value What an example says. @returns The value that a store starts with. */
const firstValue = (value: string) => (value === RANDOM ? randomBytes(32).toString("hex") : value);

/** @param root The folder of the store. @returns What `.env.example` holds. */
function readExample(root: string): EnvFile {
  return new EnvFile(readFileSync(join(root, ".env.example"), "utf8"));
}

/** @param root The folder of the store. @returns Its `.env`, or null when there is none. */
export function readEnv(root: string): EnvFile | null {
  const path = join(root, ".env");
  return existsSync(path) ? new EnvFile(readFileSync(path, "utf8")) : null;
}

/** @param root The folder of the store. @returns A `.env` with new random secrets. */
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
 * Give a `.env` the variables that it misses, of the store, its themes and its modules.
 *
 * @param root The folder of the store.
 * @param env Its `.env`, which is not saved.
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

/**
 * Write `.env` with a random value for each secret of the store. A file that exists only
 * receives the variables it misses.
 *
 * @param root The folder of the store.
 * @returns The variables that were added, and whether the file is new.
 */
export function setup(root: string): { isNew: boolean; added: string[] } {
  const known = readEnv(root);
  const env = known ?? newEnv(root);
  const added = known ? addMissing(root, env) : [...env.defined()];
  if (added.length > 0) env.save(join(root, ".env"));
  return { isNew: !known, added };
}

/**
 * Take variables out of `.env`, with their values.
 *
 * @param root The folder of the store.
 * @param names The variables.
 */
export function forgetVariables(root: string, names: Iterable<string>): void {
  const env = readEnv(root);
  if (!env) return;
  for (const name of names) env.remove(name);
  env.save(join(root, ".env"));
}
