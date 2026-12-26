import { z } from "zod";
import type { ActiveIntegration, IntegrationDefinition, IntegrationFamily } from "./definitions.js";
import { type EnvironmentVariable, listVariables, readVariables } from "./environment.js";
import { countryCodeSchema, currencyCodeSchema, localeSchema } from "./money.js";

const text = z.string().trim().min(1);
const days = z.number().int().positive();

const idSchema = z.string().regex(/^[a-z0-9-]+$/, "must be a lower-case slug");

const regionSchema = z.strictObject({
  id: idSchema,
  name: text,
  currency: currencyCodeSchema,
  countries: z.array(countryCodeSchema).min(1),
  defaultLocale: localeSchema,
  /** Standard VAT rate per country, in percent. */
  vatRates: z.record(countryCodeSchema, z.number().min(0).max(100)),
});

/** The fields of `payments`, next to the settings of each payment integration. */
const paymentsFields = {
  /** How customers pay, in the order they see. "system" places orders without money. */
  providers: z.array(text).min(1).default(["system"]),
  /** The regions that are not paid like the others: the list of each one, by its id. */
  regionProviders: z.record(idSchema, z.array(text).min(1)).default({}),
  /** What pays the affiliates. Without any, an operator does. */
  payoutProviders: z.array(z.enum(["PAYPAL", "STRIPE"])).default([]),
  stripe: z
    .strictObject({
      publishableKey: z.string().regex(/^pk_(test|live)_/, "must be a Stripe publishable key"),
      paymentMethodConfiguration: text.optional(),
    })
    .optional(),
};

/** The fields of `email`, next to the settings of each email integration. */
const emailFields = {
  /** Who sends the emails: "none" or the name of an integration. */
  adapterKey: text.default("none"),
  /** The address emails come from; the support address of the store by default. */
  fromAddress: z.email().optional(),
};

const marketingFields = {
  /** Who runs the campaigns: "none" or the name of an integration. */
  adapterKey: text.default("none"),
};

const analyticsFields = {
  /** What measures the visits and the campaigns: the names of integrations. */
  adapterKeys: z.array(text).default([]),
};

const securitySchema = z
  .strictObject({
    /** Requests a minute accepted from one address, on each sensitive endpoint. */
    requestsPerMinute: z.number().int().positive().default(30),
    customerSessionDays: days.default(30),
    affiliateSessionDays: days.default(1),
    /** Shortest password of an operator. */
    adminPasswordLength: z.number().int().min(12).max(128).default(12),
    /** Failed calls in a row after which a webhook endpoint is turned off. */
    webhookMaxFailures: z.number().int().positive().default(50),
  })
  .prefault({});

const cacheSchema = z
  .strictObject({
    /** Keeps the products, categories and regions the backend reads in Redis. */
    catalog: z.boolean().default(false),
    /** How long an entry is kept when nothing says that it changed. */
    catalogSeconds: z.number().int().min(1).max(86_400).default(300),
  })
  .prefault({});

/** Any integration a store can list. */
type AnyIntegration = IntegrationDefinition;
type Env = Readonly<Record<string, string | undefined>>;
type Path = readonly (string | number)[];
type Report = (path: Path, message: string) => void;

/** What the store's config file holds: the choices that go with its code. */
const fileSchema = z.strictObject({
  /** Names the store in the tools that several stores share. It never changes. */
  id: idSchema,
  defaultLocale: localeSchema,
  locales: z.array(localeSchema).min(1),
  defaultRegion: text,
  regions: z.array(regionSchema).min(1),
  security: securitySchema,
  cache: cacheSchema,
});

/**
 * Build the schema of what the environment says: the outside services in use, and their
 * accounts. None of it is a secret.
 *
 * @param integrations The integrations the store lists.
 * @returns The schema.
 */
function servicesSchema(integrations: readonly AnyIntegration[]) {
  const settings = (family: IntegrationFamily) =>
    Object.fromEntries(
      integrations
        .filter((integration) => integration.family === family)
        .map((integration) => [integration.name, integration.settings.optional()]),
    ) as Record<never, never>;
  return z.strictObject({
    /** The host name customers type, without a protocol. */
    domain: z
      .string()
      .regex(
        /^(localhost(:\d+)?|([a-z0-9-]+\.)+[a-z]{2,})$/,
        "must be a host name without protocol",
      )
      .default("localhost:3000"),
    payments: z.strictObject({ ...paymentsFields, ...settings("payments") }).prefault({}),
    email: z.strictObject({ ...emailFields, ...settings("email") }).prefault({}),
    marketing: z.strictObject({ ...marketingFields, ...settings("marketing") }).prefault({}),
    analytics: z.strictObject({ ...analyticsFields, ...settings("analytics") }).prefault({}),
  });
}

type StoreFile = z.output<typeof fileSchema>;
type Services = z.output<ReturnType<typeof servicesSchema>>;

/** What a store developer writes in the config file. */
export type StoreConfigInput = z.input<typeof fileSchema>;

/** The payment providers that come with Moduler, and the start of Medusa's own ids. */
const BUILT_IN_PAYMENT = /^(system|stripe|pp_.+)$/;

/** @param file A config file. @param report Called with each value that does not go with the others. */
function checkFile(file: StoreFile, report: Report): void {
  if (!file.regions.some((region) => region.id === file.defaultRegion)) {
    report(["defaultRegion"], "must be the id of one of the regions");
  }
  if (!file.locales.includes(file.defaultLocale)) {
    report(["defaultLocale"], "must be one of the locales");
  }
  const seen = new Set<string>();
  file.regions.forEach((region, index) => {
    if (!file.locales.includes(region.defaultLocale)) {
      report(["regions", index, "defaultLocale"], "must be one of the locales");
    }
    for (const country of region.countries) {
      if (seen.has(country)) {
        report(["regions", index, "countries"], `${country} already belongs to another region`);
      }
      seen.add(country);
      if (region.vatRates[country] === undefined) {
        report(["regions", index, "vatRates", country], "is required");
      }
    }
  });
}

/**
 * Check how a store is paid.
 *
 * @param payments The payment services.
 * @param file The config file.
 * @param report Called with each problem and the key it is about.
 */
function checkPayments(payments: Services["payments"], file: StoreFile, report: Report): void {
  const { providers, regionProviders, payoutProviders, stripe } = payments;
  const ids = new Set(file.regions.map(({ id }) => id));
  for (const id of Object.keys(regionProviders)) {
    if (!ids.has(id)) report(["payments", "regionProviders"], `no region has the id ${id}`);
  }
  if (stripe) return;
  if ([providers, ...Object.values(regionProviders)].some((list) => list.includes("stripe"))) {
    report(["payments", "stripe", "publishableKey"], "is required to be paid with Stripe");
  }
  if (payoutProviders.includes("STRIPE")) {
    report(["payments", "stripe", "publishableKey"], "is required to pay affiliates with Stripe");
  }
}

/**
 * Find the integrations a store uses, with their settings.
 *
 * @param services What the environment says.
 * @param file The config file.
 * @param integrations The integrations the store lists.
 * @param report Called with each problem and the key it is about.
 * @returns The integrations in use.
 */
function activate(
  services: Services,
  file: StoreFile,
  integrations: readonly AnyIntegration[],
  report: Report,
): ActiveIntegration[] {
  const settingsAt = ({ family, name }: AnyIntegration) =>
    (services[family] as Readonly<Record<string, unknown>>)[name];
  const { payments, email, marketing, analytics } = services;
  const countries = file.regions.flatMap((region) => region.countries);
  const wanted: Record<IntegrationFamily, { key: string; names: readonly string[] }> = {
    email: { key: "adapterKey", names: [email.adapterKey] },
    marketing: { key: "adapterKey", names: [marketing.adapterKey] },
    analytics: { key: "adapterKeys", names: analytics.adapterKeys },
    payments: {
      key: "providers",
      names: [
        ...payments.providers,
        ...Object.values(payments.regionProviders).flat(),
        ...(payments.payoutProviders.includes("PAYPAL") ? ["paypal"] : []),
        ...integrations
          .filter((one) => one.family === "payments" && settingsAt(one))
          .map((one) => one.name),
      ].filter((name) => !BUILT_IN_PAYMENT.test(name)),
    },
  };
  return Object.entries(wanted).flatMap(([family, { key, names }]) => {
    const listed = integrations.filter((integration) => integration.family === family);
    return [...new Set(names)].flatMap((name) => {
      if (name === "none") return [];
      const definition = listed.find((integration) => integration.name === name);
      if (!definition) {
        const found = listed.map((integration) => integration.name).join(", ") || "none";
        report([family, key], `no integration "${name}" is listed; found ${found}`);
        return [];
      }
      const parsed = definition.settings.safeParse(settingsAt(definition) ?? {});
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          report([family, name, ...(issue.path as (string | number)[])], issue.message);
        }
        return [];
      }
      const settings = parsed.data;
      return [
        {
          family: definition.family,
          name,
          settings,
          secrets: definition.secrets?.(settings) ?? [],
          purposes: definition.purposes?.(settings) ?? [],
          receivesEvents: definition.receivesEvents ?? false,
          origins: definition.origins?.(settings, { countries }) ?? {},
          browserSettings: definition.forBrowser?.(settings) ?? null,
        },
      ];
    });
  });
}

/**
 * What is known of a store before its database is read: its config file, and what its
 * environment says. `withSettings` adds the rest.
 */
export type BaseConfig = Omit<StoreFile, "id" | "regions"> &
  Omit<Services, "domain"> & {
    identity: { id: string; domain: string };
    regions: (StoreFile["regions"][number] & {
      /** How the customers of the region pay. */
      paymentProviders: string[];
    })[];
    /** The integrations the store uses, with everything the apps need to know about them. */
    integrations: readonly ActiveIntegration[];
  };

/** Raised at boot when the store config or its secrets are incomplete. */
export class StoreConfigError extends Error {
  /**
   * @param problems One line per invalid key, each starting with the key's path or its variable.
   */
  constructor(readonly problems: readonly string[]) {
    super(`Invalid store config:\n${problems.map((problem) => `  - ${problem}`).join("\n")}`);
    this.name = "StoreConfigError";
  }
}

/** Start of the name of every variable that describes the store's services. */
const VARIABLE_PREFIX = "STORE";

/**
 * List the environment variables that describe the store's services, such as
 * `STORE_EMAIL_SMTP_HOST` for `email.smtp.host`.
 *
 * @param integrations The integrations the store lists.
 * @returns The variables, in the order of the schema.
 */
export function storeVariables(
  integrations: readonly AnyIntegration[] = [],
): EnvironmentVariable[] {
  return listVariables(servicesSchema(integrations), VARIABLE_PREFIX);
}

/**
 * Put together the config file of a store and its environment, and check them.
 *
 * @param input The config file. It goes with the code, and says nothing about the server.
 * @param integrations The integrations the store can use; the environment names those in use.
 * @param env The environment, `process.env` by default.
 * @returns The config, with every default.
 * @throws {StoreConfigError} If something is missing or invalid; the message names each key of
 *   the file and each variable.
 */
export function defineStoreConfig(
  input: StoreConfigInput,
  integrations: readonly AnyIntegration[] = [],
  env: Env = process.env,
): BaseConfig {
  const problems: string[] = [];
  const report: Report = (path, message) => {
    problems.push(`${path.join(".") || "config"}: ${message}`);
  };
  const file = fileSchema.safeParse(input);
  if (file.success) checkFile(file.data, report);
  else for (const { path, message } of file.error.issues) report(path as Path, message);

  const variables = storeVariables(integrations);
  const nameOf = new Map(variables.map(({ path, name }) => [path.join("."), name]));
  const reportVariable: Report = (path, message) => {
    // A problem inside a list or an object is about the variable that holds all of it.
    for (let length = path.length; length > 0; length--) {
      const name = nameOf.get(path.slice(0, length).join("."));
      if (name) return void problems.push(`${name}: ${message}`);
    }
    report(path, message);
  };
  const services = servicesSchema(integrations).safeParse(readVariables(variables, env));
  if (!services.success) {
    for (const { path, message } of services.error.issues) reportVariable(path as Path, message);
  }
  if (!file.success || !services.success) throw new StoreConfigError(problems);

  checkPayments(services.data.payments, file.data, reportVariable);
  const active = activate(services.data, file.data, integrations, reportVariable);
  if (problems.length > 0) throw new StoreConfigError(problems);
  const { id, regions, ...rest } = file.data;
  const { domain, ...used } = services.data;
  const { providers, regionProviders } = used.payments;
  return {
    ...rest,
    ...used,
    identity: { id, domain },
    regions: regions.map((region) => ({
      ...region,
      paymentProviders: regionProviders[region.id] ?? providers,
    })),
    integrations: active,
  };
}

/**
 * Get the address of a store.
 *
 * @param config The store config.
 * @returns The address, without a final slash; HTTPS everywhere but on the developer's machine.
 */
export function storeUrl(config: { identity: { domain: string } }): string {
  const { domain } = config.identity;
  return `${domain.startsWith("localhost") ? "http" : "https"}://${domain}`;
}

/**
 * Get Medusa's id of a payment provider: `pp_<identifier>_<id>`, where both are its name.
 *
 * @param name The name in the store config.
 * @returns The id; a name that starts with `pp_` is already one.
 */
export function paymentProviderId(name: string): string {
  if (name === "system") return "pp_system_default";
  return name.startsWith("pp_") ? name : `pp_${name}_${name}`;
}

/**
 * List the secrets the backend needs, by the name of their variable. Those of the supplier are
 * not here, because the admin chooses the supplier.
 *
 * @param config The store config.
 * @returns The variable names, without duplicates.
 */
export function requiredSecrets(config: BaseConfig): string[] {
  const { payments, integrations } = config;
  const names = [
    "DATABASE_URL",
    "JWT_SECRET",
    "COOKIE_SECRET",
    "MODULER_SIGNING_SECRET",
    "MODULER_ENCRYPTION_KEY",
    ...integrations.flatMap(({ secrets }) => secrets),
  ];
  if (payments.stripe) names.push("STRIPE_API_KEY", "STRIPE_WEBHOOK_SECRET");
  if (payments.payoutProviders.includes("PAYPAL")) names.push("PAYPAL_PAYOUTS_WEBHOOK_ID");
  if (payments.payoutProviders.includes("STRIPE")) names.push("STRIPE_CONNECT_WEBHOOK_SECRET");
  return [...new Set(names)];
}

/**
 * Check that every secret a store needs is set.
 *
 * @param config The store config.
 * @param env The environment to read, usually `process.env`.
 * @throws {StoreConfigError} If a variable is missing or empty; the message names it.
 */
export function assertSecrets(config: BaseConfig, env: Env): void {
  const missing = requiredSecrets(config).filter((name) => !env[name]?.trim());
  if (missing.length > 0) {
    throw new StoreConfigError(missing.map((name) => `${name}: environment variable is not set`));
  }
}
