import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import semver from "semver";
import { CommandError } from "./env-file.ts";
import { isOfficial } from "./package-names.ts";
import type { Runner } from "./runner.ts";
import { checkSignature, type RegistryKey, type SignedPackage } from "./signature.ts";

/** What a package only needs where it is written: npm would install it in every store. */
const FOR_AUTHORS = ["devDependencies", "scripts", "typedocOptions"] as const;

/** What the `package.json` of a package says. */
export type Manifest = { name?: string; version?: string } & Partial<Record<string, unknown>>;

/** A version of a package. */
interface Release {
  version: string;
  /** The packages that it expects in the store, with their versions. */
  peerDependencies?: Record<string, string>;
  /** Why nobody should install it any more. */
  deprecated?: string;
}

/** The last versions of a package, for one store. */
export interface Versions {
  /** The last one that goes with this version of the store; null when none does. */
  latest: string | null;
  /** A later one, which waits for an update of the store; null when there is none. */
  next: string | null;
}

/** An official theme or module, as the search of npm shows it. */
export interface Found {
  name: string;
  description: string;
}

/** @param manifest What a package says. @returns The text that a store keeps of it. */
export function manifestText(manifest: Manifest): string {
  const kept = Object.entries(manifest).filter(
    ([key]) => !(FOR_AUTHORS as readonly string[]).includes(key),
  );
  return `${JSON.stringify(Object.fromEntries(kept), null, 2)}\n`;
}

/** The official themes and modules on npm. */
export class Registry {
  readonly #runner: Runner;
  readonly #keys: (() => Promise<RegistryKey[]>) | undefined;

  /**
   * @param runner Runs npm and tar.
   * @param keys Reads the keys of npm. With it, a package that npm did not sign is refused.
   */
  constructor(runner: Runner, keys?: () => Promise<RegistryKey[]>) {
    this.#runner = runner;
    this.#keys = keys;
  }

  /**
   * Search for the official themes and modules.
   *
   * @returns Those that exist.
   * @throws {CommandError} If npm does not answer.
   */
  async search(): Promise<Found[]> {
    const found = await this.#ask<{ name: string; description?: string }[]>([
      "search",
      "@modulerjs",
      "--searchlimit=250",
    ]);
    return found
      .filter(({ name }) => isOfficial(name))
      .map(({ name, description = "" }) => ({ name, description }));
  }

  /**
   * Find the versions of a package that matter to a store.
   *
   * @param name The package.
   * @param installed The version of each package that the store has.
   * @returns The last one that goes with the store, and the one that waits for its update.
   * @throws {CommandError} If npm does not answer, or does not know the package.
   */
  async versions(name: string, installed: ReadonlyMap<string, string>): Promise<Versions> {
    const fields = ["version", "peerDependencies", "deprecated"];
    // Without a pre-release: the range excludes them.
    const answer = await this.#ask<Release | Release[]>(["view", `${name}@>=0.0.0`, ...fields]);
    const releases = [answer]
      .flat()
      .filter(({ deprecated }) => !deprecated)
      .sort((a, b) => semver.rcompare(a.version, b.version));
    const latest = releases.find((one) => fits(one.peerDependencies, installed))?.version ?? null;
    const [last] = releases;
    return { latest, next: last && last.version !== latest ? last.version : null };
  }

  /**
   * Download a version of a package, as a store keeps it.
   *
   * @param name The package.
   * @param version Its version.
   * @param work An empty folder.
   * @returns The folder with its files.
   * @throws {CommandError} If npm does not have it, or it is not what it should be.
   */
  async download(name: string, version: string, work: string): Promise<string> {
    const pack = ["npm", "pack", `${name}@${version}`, "--silent", "--pack-destination", work];
    // npm checks the archive against the hash of the registry.
    await this.#runner.run(pack as [string, ...string[]], { capture: true });
    const archive = readdirSync(work).find((file) => file.endsWith(".tgz"));
    if (!archive) throw new CommandError(`npm did not give ${name}.`);
    if (this.#keys) await this.#checkSignature(name, version, join(work, archive));
    const folder = join(work, "new");
    mkdirSync(folder);
    const unpack = ["-xzf", join(work, archive), "-C", folder, "--strip-components=1"];
    await this.#runner.run(["tar", ...unpack], { capture: true });
    const entries = readdirSync(folder, { recursive: true, withFileTypes: true });
    if (entries.some((entry) => !entry.isFile() && !entry.isDirectory())) {
      throw new CommandError(`${name} holds something else than files.`);
    }
    const file = join(folder, "package.json");
    const manifest = JSON.parse(readFileSync(file, "utf8")) as Manifest;
    if (manifest.name !== name || manifest.version !== version) {
      throw new CommandError(`npm gave another package than ${name} ${version}.`);
    }
    writeFileSync(file, manifestText(manifest));
    return folder;
  }

  /** @throws {CommandError} If npm did not sign this archive as this version of the package. */
  async #checkSignature(name: string, version: string, archive: string): Promise<void> {
    const about = await this.#ask<{
      "dist.signatures"?: SignedPackage["signatures"];
      time: Record<string, string>;
    }>(["view", `${name}@${version}`, "dist.signatures", "time"]);
    const { time, "dist.signatures": signatures = [] } = about;
    const signed = { name, version, signatures, publishedAt: time[version] ?? "" };
    checkSignature(signed, readFileSync(archive), await this.#keys!());
  }

  /** @param args What to ask npm. @returns Its answer. */
  async #ask<Answer>(args: string[]): Promise<Answer> {
    const text = await this.#runner.run(["npm", ...args, "--json"], { capture: true });
    try {
      return JSON.parse(text) as Answer;
    } catch {
      throw new CommandError("npm did not answer.");
    }
  }
}

/**
 * Tell whether a package goes with a store.
 *
 * @param peers The packages that it expects, with their versions.
 * @param installed The version of each package that the store has.
 * @returns Whether every one that the store has is of an accepted version.
 */
export function fits(
  peers: Readonly<Record<string, string>> = {},
  installed: ReadonlyMap<string, string>,
): boolean {
  return Object.entries(peers).every(([name, range]) => {
    const version = installed.get(name);
    return !version || semver.satisfies(version, range, { includePrerelease: true });
  });
}
