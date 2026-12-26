import type { z } from "zod";
import type { ConsentPurpose } from "./events.js";

/** What an integration does for a store. Suppliers have their own adapters. */
export type IntegrationFamily = "email" | "marketing" | "analytics" | "payments";

/** The addresses a page may reach for a tool. The browser blocks every other one. */
export interface Origins {
  script?: readonly string[];
  style?: readonly string[];
  connect?: readonly string[];
  image?: readonly string[];
  frame?: readonly string[];
}

/**
 * What an integration needs from a store. It holds no code of the tool, because both apps read
 * it: the adapters are apart, one for the server and one for the browser.
 */
export interface IntegrationDefinition<
  Family extends IntegrationFamily = IntegrationFamily,
  Name extends string = string,
  Settings extends z.ZodObject = z.ZodObject,
> {
  family: Family;
  /** Its name in the variables of the store, such as `smtp` in `STORE_EMAIL_SMTP_HOST`. */
  name: Name;
  /** Its settings. Each one comes from a variable; none of them is a secret. */
  settings: Settings;
  /** The environment variables that hold its secrets. */
  secrets?(settings: z.output<Settings>): string[];
  /** The consents it needs, in the browser or on the server. Without any, everyone is counted. */
  purposes?(settings: z.output<Settings>): ConsentPurpose[];
  /** Whether it also receives the store's events on the server, through an `EventSink`. */
  receivesEvents?: boolean;
  /** The addresses its script needs, in a store that sells to these countries. */
  origins?(settings: z.output<Settings>, store: { countries: readonly string[] }): Origins;
  /** The settings its script receives. Everyone can read them. */
  forBrowser?(settings: z.output<Settings>): Record<string, unknown>;
}

/** An integration the store uses, as plain data. */
export interface ActiveIntegration {
  family: IntegrationFamily;
  name: string;
  settings: Readonly<Record<string, unknown>>;
  secrets: readonly string[];
  purposes: readonly ConsentPurpose[];
  receivesEvents: boolean;
  origins: Origins;
  /** What its script receives, or null when it has none. */
  browserSettings: Readonly<Record<string, unknown>> | null;
}

/** The names Moduler gives to its own deliveries of events. */
const RESERVED = new Set(["email", "marketing", "webhook"]);

/**
 * Describe an integration, so that a store can list it.
 *
 * @param definition The integration.
 * @returns The same definition, with its exact type.
 * @throws {Error} If its name cannot be part of the name of a variable, or is one of Moduler's.
 */
export function defineIntegration<
  const Family extends IntegrationFamily,
  const Name extends string,
  Settings extends z.ZodObject,
>(
  definition: IntegrationDefinition<Family, Name, Settings>,
): IntegrationDefinition<Family, Name, Settings> {
  const { family, name } = definition;
  if (!/^[a-z][a-zA-Z0-9]*$/.test(name)) {
    throw new Error(`"${name}" must be in camel case to name an integration`);
  }
  if (family === "analytics" && RESERVED.has(name)) {
    throw new Error(`"${name}" is a name of Moduler`);
  }
  return definition;
}

/**
 * Read the settings of an integration.
 *
 * @param config The store config.
 * @param definition The integration.
 * @returns Its settings, with their type.
 * @throws {Error} If the store does not use it.
 */
export function settingsOf<Settings extends z.ZodObject>(
  config: { integrations: readonly ActiveIntegration[] },
  definition: Pick<
    IntegrationDefinition<IntegrationFamily, string, Settings>,
    "family" | "name" | "settings"
  >,
): z.output<Settings> {
  const { family, name } = definition;
  const active = config.integrations.find(
    (integration) => integration.family === family && integration.name === name,
  );
  if (!active) throw new Error(`The store does not use ${family}.${name}`);
  return active.settings as z.output<Settings>;
}
