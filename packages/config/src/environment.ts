import type { z } from "zod";
import { definitionOf, listLeaves, type SchemaDefinition, setAt } from "./schema.js";

type Env = Readonly<Record<string, string | undefined>>;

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
 * in capitals.
 *
 * @param schema The schema of an object.
 * @param prefix The start of every name.
 * @returns The variables, in the order of the schema.
 */
export function listVariables(schema: z.ZodType, prefix: string): EnvironmentVariable[] {
  return listLeaves(schema).map(({ path, definition }) => {
    const format = formatOf(definition);
    const name = [prefix, ...path.map((key) => key.replace(/([A-Z])/g, "_$1").toUpperCase())];
    return {
      name: name.join("_"),
      path,
      format,
      ...(format === "list" && { entries: entriesOf(definition) }),
    };
  });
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
 * Read an object from environment variables. One that is not set, or empty, is left out.
 *
 * @param variables The variables that count.
 * @param env The environment.
 * @returns The object.
 */
export function readVariables(
  variables: readonly EnvironmentVariable[],
  env: Env,
): Record<string, unknown> {
  const value: Record<string, unknown> = {};
  for (const { name, path, format, entries } of variables) {
    const text = env[name]?.trim();
    if (!text) continue;
    setAt(value, path, parse(text, format, entries));
  }
  return value;
}
