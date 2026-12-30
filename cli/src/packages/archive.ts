import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { unzipSync, zipSync } from "fflate";
import semver from "semver";
import { EnvFile } from "../store/env-file.ts";
import { CommandError } from "../errors.ts";
import {
  FAMILIES,
  familyOf,
  folderOf,
  isModule,
  isOfficial,
  isPackageName,
  NO_MODULE,
  prefixOf,
  shortName,
} from "./package-names.ts";
import type { Manifest } from "./registry.ts";

/** The largest archive, and what it can hold. */
export const MAX_ARCHIVE_BYTES = 10_000_000;
const MAX_BYTES = 50_000_000;
const MAX_FILES = 2000;
/** What a store writes in the folder of a package that came from an archive. */
export const MARKER = ".archive.json";
export const EXAMPLE = ".env.example";
/** The parts of a store that a module cannot take the name of. */
const RESERVED = new Set(["core", "admin", "storefront"]);
/** What belongs to the computer of the author. */
const LEFT_OUT = ["node_modules", "coverage"];
/** Every archive of the same files is the same. */
const DATE = "1980-01-02";
/** The paths that every system can write. */
const PATH = /^[\w@()[\]+. -]+(\/[\w@()[\]+. -]+)*$/;

/** What a module and a theme are made of, besides `package.json`. One of each list is enough. */
const MODULE_FILES = [
  ["src/index.ts"],
  ["src/install.ts"],
  ["src/remove.ts"],
  [
    ...["src/server.ts", "src/browser.ts", "src/browser.tsx"],
    ...["src/shop/index.ts", "src/admin.ts", "src/admin.tsx"],
  ],
];
const THEME_FILES = [
  ["index.ts"],
  ["theme.css"],
  ["email/index.ts"],
  ["content/index.ts"],
  ["install.ts"],
  ["remove.ts"],
];

type Files = Record<string, Uint8Array>;

/** A theme or a module of any author, once checked. */
interface PackedPackage {
  name: string;
  version: string;
  manifest: Manifest;
  /** Its files, by their path. */
  files: Files;
}

/**
 * Check a theme or a module, and put it in an archive that a store can install.
 *
 * @param folder Its folder.
 * @returns The name of the package, the one of its archive, and the archive.
 * @throws {CommandError} If a store would refuse it; the message lists every problem.
 */
export function pack(folder: string): { name: string; file: string; content: Uint8Array } {
  if (!existsSync(join(folder, "package.json"))) {
    throw new CommandError(
      `${folder} has no package.json: give the folder of a theme or a module.`,
    );
  }
  const { name, version, files } = check(filesOf(folder));
  const top = `${shortName(name)}-${version}`;
  const entries = Object.entries(files).map(([path, bytes]) => [`${top}/${path}`, bytes]);
  const content = zipSync(Object.fromEntries(entries) as Files, { level: 9, mtime: DATE });
  if (content.length > MAX_ARCHIVE_BYTES) throw new CommandError(TOO_LARGE);
  return { name, file: `${top}.zip`, content };
}

const TOO_LARGE = `The archive is too large: ${MAX_ARCHIVE_BYTES / 1_000_000} MB and ${MAX_FILES} files at most.`;

/**
 * Read an archive that anybody may have made. Nothing of it is written, nor run.
 *
 * @param content The archive.
 * @returns The theme or the module that it holds.
 * @throws {CommandError} If a store cannot take it; the message lists every problem.
 */
export function unpack(content: Uint8Array): PackedPackage {
  if (content.length > MAX_ARCHIVE_BYTES) throw new CommandError(TOO_LARGE);
  let files: Files;
  let [bytes, count] = [0, 0];
  try {
    files = unzipSync(content, {
      filter: ({ name, originalSize }) => {
        if (name.endsWith("/") || /(^|\/)(__MACOSX|\.DS_Store)(\/|$)/.test(name)) return false;
        bytes += originalSize;
        count += 1;
        // Before anything is read: a small archive can hold a very large file.
        if (bytes > MAX_BYTES || count > MAX_FILES) throw new CommandError(TOO_LARGE);
        return true;
      },
    });
  } catch (error) {
    if (error instanceof CommandError) throw error;
    throw new CommandError("This file is no .zip archive, or it is damaged.", { cause: error });
  }
  return check(withoutTop(files));
}

/** @param files The files of an archive. @returns Them from the folder that holds them all, if any. */
function withoutTop(files: Files): Files {
  const paths = Object.keys(files);
  const top = paths[0]?.split("/")[0];
  if ("package.json" in files || !paths.every((path) => path.startsWith(`${top}/`))) return files;
  return Object.fromEntries(
    Object.entries(files).map(([path, content]) => [path.slice(top!.length + 1), content]),
  );
}

/** @param folder A package. @returns Its files, without those of the computer of its author. */
function filesOf(folder: string): Files {
  const files: Files = {};
  const read = (parent: string) => {
    for (const entry of readdirSync(join(folder, parent), { withFileTypes: true })) {
      const path = parent ? `${parent}/${entry.name}` : entry.name;
      if (LEFT_OUT.includes(entry.name)) continue;
      if (entry.name.startsWith(".") && path !== EXAMPLE) continue;
      if (entry.isDirectory()) read(path);
      else if (entry.isFile()) files[path] = readFileSync(join(folder, path));
      else throw new CommandError(`${path} is a link: an archive only holds files.`);
    }
  };
  read("");
  return files;
}

/** @param files A package. @returns It. @throws {CommandError} With all that is wrong with it. */
function check(files: Files): PackedPackage {
  const manifest = manifestIn(files);
  const { name = "", version = "" } = manifest;
  if (!isPackageName(name)) {
    throw new CommandError(
      `The name in package.json must be like module-email-post or theme-dune, with your scope if you have one: "${name}" is not.`,
    );
  }
  const folder = folderOf(name);
  const problems = [
    ...aboutName(name, folder),
    ...(semver.valid(version) ? [] : [`"${version}" is no version: write one such as 1.0.0`]),
    ...aboutFiles(Object.keys(files), folder),
    ...aboutPackages(manifest),
    ...aboutVariables(files[EXAMPLE], folder),
  ];
  if (problems.length > 0) {
    throw new CommandError(
      [`A store cannot take ${name}:`, ...problems.map((problem) => `  - ${problem}`)].join("\n"),
    );
  }
  return { name, version, manifest, files };
}

/** @returns What `package.json` says. @throws {CommandError} If it is missing or no object. */
function manifestIn(files: Files): Manifest {
  try {
    const manifest = JSON.parse(new TextDecoder().decode(files["package.json"])) as Manifest;
    if (typeof manifest.name !== "string" || typeof manifest.version !== "string") throw null;
    return manifest;
  } catch {
    throw new CommandError("It has no package.json with a name and a version.");
  }
}

/** @returns What is wrong with the name of a package. */
function aboutName(name: string, folder: string): string[] {
  if (isOfficial(name)) return ["@moduler is the scope of Moduler: use yours, or none"];
  if (!isModule(folder)) return [];
  const own = folder.slice("local/modules/".length);
  // The core and the applications of the store have these names already.
  if (Object.hasOwn(FAMILIES, own) || RESERVED.has(own)) return [`"${own}" is a name of Moduler`];
  return own === `${familyOf(folder)}-${NO_MODULE}` ? [`"${NO_MODULE}" is a name of Moduler`] : [];
}

/** @returns The files that are missing, and those that have no place in a package. */
function aboutFiles(paths: readonly string[], folder: string): string[] {
  const needed = isModule(folder) ? MODULE_FILES : THEME_FILES;
  const lower = paths.map((path) => path.toLowerCase());
  const isWrong = (path: string, index: number) =>
    !PATH.test(path) ||
    path.split("/").some((part) => /^\.+$|[. ]$|^node_modules$/.test(part)) ||
    /^\.(?!env\.example$)/.test(path) ||
    // Windows and macOS have one file for both.
    lower.indexOf(lower[index]!) !== index;
  return [
    ...needed
      .filter((choices) => !choices.some((path) => paths.includes(path)))
      .map((choices) => `${choices.join(" or ")} is missing`),
    ...paths.filter(isWrong).map((path) => `${JSON.stringify(path)} cannot be in a package`),
  ];
}

/** @returns What is wrong with the packages that it needs. */
function aboutPackages(manifest: Manifest): string[] {
  const peers = rangesOf(manifest.peerDependencies);
  const all = [
    ...Object.entries(peers),
    ...Object.entries(rangesOf(manifest.dependencies)),
    ...Object.entries(rangesOf(manifest.optionalDependencies)),
  ];
  const isBundled = manifest.bundleDependencies || manifest.bundledDependencies;
  return [
    ...(peers["@moduler/sdk"]
      ? []
      : ['peerDependencies needs "@moduler/sdk", with the versions that it goes with']),
    // An address could give another code every day, and npm would check nothing.
    ...all
      .filter(([, range]) => typeof range !== "string" || semver.validRange(range) === null)
      .map(([name]) => `${name} must be a version of npm, such as ^1.0.0`),
    ...(isBundled ? ["bundleDependencies is not accepted: npm installs what it needs"] : []),
  ];
}

/** @param value A list of packages, which nothing checked yet. @returns It, or an empty one. */
const rangesOf = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null ? { ...value } : {};

/** @returns The variables that could replace those of the store, or of another package. */
function aboutVariables(example: Uint8Array | undefined, folder: string): string[] {
  if (!example) return [];
  const prefix = prefixOf(folder);
  const names = [...new EnvFile(new TextDecoder().decode(example)).names()];
  return names
    .filter((name) => !name.startsWith(prefix))
    .map((name) => `${EXAMPLE}: the name of ${name} must start with ${prefix}`);
}
