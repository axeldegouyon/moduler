import { CommandError } from "./env-file.ts";

const SCOPE = "@moduler/";
/** What a store without any theme starts with: nothing can be shown without one. */
export const FIRST_THEME = "theme-linen";
/** The scope of an author, then the kind and the name. `theme-testkit` tests the themes, and is none. */
const NAME = /^(?:@[a-z0-9][\w.-]*\/)?(theme|module)-((?!testkit$)[a-z0-9]+(?:-[a-z0-9]+)*)$/;

/** What the modules are for, as `@moduler/config` knows them. */
export const FAMILIES: Readonly<Record<string, { label: string; isSingle: boolean }>> = {
  payment: { label: "Payment", isSingle: false },
  email: { label: "Emails", isSingle: true },
  marketing: { label: "Marketing", isSingle: true },
  analytics: { label: "Analytics", isSingle: false },
  supplier: { label: "Suppliers", isSingle: false },
  cdn: { label: "CDN", isSingle: true },
};
/** The choice of no module in a family. */
export const NO_MODULE = "none";

/** @param text What the operator typed. @returns Whether it names a theme or a module. */
export const isPackageName = (text: string): boolean => NAME.test(text);

/** @param name A package. @returns Whether it is a theme or a module of Moduler, by its full name. */
export const isOfficial = (name: string): boolean => name.startsWith(SCOPE) && NAME.test(name);

/**
 * @param text A name.
 * @returns It with its scope: the one of Moduler, when there is none.
 * @throws {CommandError} If it is not the name of a theme or a module.
 */
export function fullName(text: string): string {
  if (!NAME.test(text)) {
    throw new CommandError(`"${text}" is no theme and no module. Type a name such as email-smtp.`);
  }
  return text.startsWith("@") ? text : `${SCOPE}${text}`;
}

/** What a flag names: a module or a theme. */
export type PackageKind = "module" | "theme";

/**
 * Find the package that an operator names with a flag.
 *
 * @param kind The flag.
 * @param text What follows it, such as `email-smtp` or `@someone/module-email-own`.
 * @returns Its full name.
 * @throws {CommandError} If it cannot be one.
 */
export function packageOf(kind: PackageKind, text: string): string {
  const [, scope = "", name = ""] = /^(@[^/]+\/)?(.*)$/.exec(text)!;
  const other = kind === "module" ? "theme" : "module";
  if (name.startsWith(`${other}-`)) {
    throw new CommandError(`"${text}" is no ${kind}: name it with --${other}.`);
  }
  const full = fullName(`${scope}${name.startsWith(`${kind}-`) ? "" : `${kind}-`}${name}`);
  if (kind === "module" && !Object.hasOwn(FAMILIES, familyOf(folderOf(full)))) {
    const starts = Object.keys(FAMILIES).join("-, ");
    throw new CommandError(`"${text}" is no module: its name starts with ${starts}-.`);
  }
  return full;
}

/** @param name A theme or a module. @returns The flag that names it in a command. */
export function flagOf(name: string): string {
  const [, scope = ""] = /^(@[^/]+\/)/.exec(name) ?? [];
  const [, kind, short] = NAME.exec(name)!;
  return `--${kind} ${scope === SCOPE ? "" : scope}${short}`;
}

/** @param name A theme or a module. @returns The name that the operator types. */
export const shortName = (name: string): string => name.replace(/^@[^/]+\//, "");

/** @param name A theme or a module. @returns Its folder in a store. */
export function folderOf(name: string): string {
  const [, kind, short] = NAME.exec(name)!;
  return `local/${kind}s/${short}`;
}

/** @param folder The folder of a theme or a module. @returns Whether it is one of a module. */
export const isModule = (folder: string): boolean => folder.startsWith("local/modules/");

/** @param folder The folder of a module. @returns Its family, such as `payment`. */
export const familyOf = (folder: string): string => folder.split("/")[2]!.split("-")[0]!;

/** @param folder A theme or a module. @returns The start of its variables, such as `EMAIL_SMTP_`. */
export function prefixOf(folder: string): string {
  const [, , name = ""] = folder.split("/");
  const start = isModule(folder) ? "" : "THEME_";
  return `${start}${name.replaceAll("-", "_").toUpperCase()}_`;
}
