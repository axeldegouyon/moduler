import type { z } from "zod";

type Env = Readonly<Record<string, string | undefined>>;

/** The parts of a Zod schema that say how to read a text. */
interface SchemaDefinition {
  type: string;
  innerType?: z.ZodType;
  shape?: Record<string, z.ZodType>;
  element?: z.ZodType;
  items?: z.ZodType[];
}

/** How the text of a variable becomes a value. */
type Format = "text" | "number" | "boolean" | "list" | "json";

export interface EnvironmentVariable {
  name: string;
  /** Where its value goes. */
  path: readonly string[];
  format: Format;
  /** The format of each entry of a list. */
  entries?: Format;
}

const WRAPPERS = new Set(["optional", "default", "prefault", "nullable", "readonly"]);

/** @param schema A schema. @returns Its definition, without what makes it optional. */
function definitionOf(schema: z.ZodType): SchemaDefinition {
  const definition = (schema as unknown as { def: SchemaDefinition }).def;
  return WRAPPERS.has(definition.type) ? definitionOf(definition.innerType!) : definition;
}

/** @param definition What a value must be. @returns How to read it from a text. */
function formatOf(definition: SchemaDefinition): Format {
  switch (definition.type) {
    case "string":
    case "enum":
      return "text";
    case "number":
    case "boolean":
      return definition.type;
    case "array":
    case "tuple":
      return entriesOf(definition) === "json" ? "json" : "list";
    default:
      return "json";
  }
}

/** @param definition A list. @returns The format of its entries. */
function entriesOf({ element, items }: SchemaDefinition): Format {
  return formatOf(definitionOf(element ?? items![0]!));
}

/**
 * List the variables that can set the values of a schema: a prefix, then the path of the value
 * in capitals. Keys that end with `Env` are left out, because they name a variable themselves.
 *
 * @param schema The schema of an object.
 * @param prefix The start of every name.
 * @param path Where the object is.
 * @returns The variables, in the order of the schema.
 */
export function listVariables(
  schema: z.ZodType,
  prefix: string,
  path: readonly string[] = [],
): EnvironmentVariable[] {
  const definition = definitionOf(schema);
  if (definition.type === "object") {
    return Object.entries(definition.shape!).flatMap(([key, value]) =>
      key.endsWith("Env") ? [] : listVariables(value, prefix, [...path, key]),
    );
  }
  const format = formatOf(definition);
  const name = [prefix, ...path.map((key) => key.replace(/([A-Z])/g, "_$1").toUpperCase())];
  return [
    {
      name: name.join("_"),
      path,
      format,
      ...(format === "list" && { entries: entriesOf(definition) }),
    },
  ];
}

/**
 * Read a text. One that does not suit its format is returned as it is, so that the schema
 * refuses it with its own message.
 *
 * @param text The value of a variable.
 * @param format What it should be.
 * @returns The value.
 */
function parse(text: string, format: Format, entries: Format = "text"): unknown {
  switch (format) {
    case "number":
      return Number.isNaN(Number(text)) ? text : Number(text);
    case "boolean":
      return text === "true" ? true : text === "false" ? false : text;
    case "list":
      if (text === "none") return [];
      return text.split(",").flatMap((entry) => {
        const value = entry.trim();
        return value ? [parse(value, entries)] : [];
      });
    case "json":
      try {
        return JSON.parse(text) as unknown;
      } catch {
        return text;
      }
    default:
      return text;
  }
}

/**
 * Put the values of environment variables over an object. A variable that is not set, or empty,
 * changes nothing.
 *
 * @param input The object, which is not changed.
 * @param variables The variables that count.
 * @param env The environment.
 * @returns The new object, and the variables that were used, by the path they set.
 */
export function applyVariables(
  input: Readonly<Record<string, unknown>>,
  variables: readonly EnvironmentVariable[],
  env: Env,
): { value: Record<string, unknown>; used: ReadonlyMap<string, string> } {
  const value = { ...input };
  const used = new Map<string, string>();
  for (const { name, path, format, entries } of variables) {
    const text = env[name]?.trim();
    if (!text) continue;
    used.set(path.join("."), name);
    let target = value;
    for (const key of path.slice(0, -1)) {
      target[key] = { ...(target[key] as Record<string, unknown> | undefined) };
      target = target[key] as Record<string, unknown>;
    }
    target[path.at(-1)!] = parse(text, format, entries);
  }
  return { value, used };
}
