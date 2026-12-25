import { z } from "zod";
import type { ActiveIntegration, IntegrationDefinition, IntegrationFamily } from "./definitions.js";
import { applyVariables, type EnvironmentVariable, listVariables } from "./environment.js";
import { CONSENT_PURPOSES, type ConsentPurpose } from "./events.js";
import { countryCodeSchema, currencyCodeSchema, localeSchema } from "./money.js";

const text = z.string().trim().min(1);
const amount = z.number().nonnegative();
const days = z.number().int().positive();
const hours = z.number().positive();

/** Name of an environment variable; the config never holds the secret itself. */
export const secretName = z
  .string()
  .regex(/^[A-Z][A-Z0-9_]*$/, "must be the name of an environment variable, not its value");

const identitySchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/, "must be a lower-case slug"),
  name: text,
  domain: z
    .string()
    .regex(/^(localhost(:\d+)?|([a-z0-9-]+\.)+[a-z]{2,})$/, "must be a host name without protocol"),
  supportEmail: z.email(),
  legalEntity: z.strictObject({
    name: text,
    address: text,
    country: countryCodeSchema,
    registrationNumber: text.optional(),
    vatNumber: text.optional(),
  }),
});

const regionSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/, "must be a lower-case slug"),
  name: text,
  currency: currencyCodeSchema,
  countries: z.array(countryCodeSchema).min(1),
  defaultLocale: localeSchema,
  /** Standard VAT rate per country, in percent. */
  vatRates: z.record(countryCodeSchema, z.number().min(0).max(100)),
  /** Only when this region differs from `payments.providers`. */
  paymentProviders: z.array(text).min(1).optional(),
});

/** The fields of `payments`, next to the settings of each payment integration. */
const paymentsFields = {
  /** How customers pay, in the order they see. "system" places orders without money. */
  providers: z.array(text).min(1).optional(),
  stripe: z
    .strictObject({
      publishableKey: z.string().regex(/^pk_(test|live)_/, "must be a Stripe publishable key"),
      secretKeyEnv: secretName.default("STRIPE_API_KEY"),
      webhookSecretEnv: secretName.default("STRIPE_WEBHOOK_SECRET"),
      paymentMethodConfiguration: text.optional(),
    })
    .optional(),
  /** Cart value above which the buy-now-pay-later method is offered. */
  payLaterMinimum: amount.optional(),
};

const shippingPriceSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("pass_through") }),
  z.strictObject({
    type: z.literal("markup"),
    percent: z.number().nonnegative().default(0),
    fixed: amount.default(0),
  }),
  z.strictObject({ type: z.literal("flat"), amount }),
]);

const shippingSchema = z.strictObject({
  price: shippingPriceSchema,
  /** Cart total from which shipping is free, per currency. */
  freeOver: z.record(currencyCodeSchema, amount).default({}),
  packagingAllowanceG: z.number().int().nonnegative().default(0),
  rateChangeAlertPercent: z.number().positive().default(10),
});

const returnsSchema = z
  .strictObject({
    windowDays: z.number().int().min(14, "EU law sets a 14-day minimum").default(14),
  })
  .prefault({});

/** How long the links of the emails work. */
const linksSchema = z
  .strictObject({
    orderStatusDays: days.default(90),
    cartDays: days.default(14),
    reviewDays: days.default(30),
    subscriptionDays: days.default(30),
    privacyRequestDays: days.default(2),
    signInMinutes: z.number().int().min(5).max(1440).default(30),
  })
  .prefault({});

const affiliatesSchema = z
  .strictObject({
    defaultCommissionRate: z.number().min(0).max(1).default(0.1),
    attributionWindowDays: days.default(30),
    payouts: z
      .strictObject({
        providers: z.array(z.enum(["PAYPAL", "STRIPE"])).default([]),
        schedule: z.enum(["weekly", "monthly"]).default("monthly"),
        minimumAmount: amount.default(50),
        automatic: z.boolean().default(false),
      })
      .prefault({}),
  })
  .prefault({});

const lifecycleSchema = z
  .strictObject({
    abandonedCartHours: z.tuple([hours, hours, hours]).default([1, 24, 72]),
    lostCartDays: days.default(7),
    browseAbandonedHours: hours.default(24),
    /** Days before the same product can be recalled to the same visitor. */
    browseRepeatDays: days.default(14),
    reviewRequestDays: days.default(14),
    repurchaseDays: days.default(30),
    inactivityDays: days.default(30),
    inactivityOfferDays: days.default(7),
    suppressAfterDays: days.default(90),
    couponTemplates: z
      .strictObject({ cartAbandoned: text.optional(), customerInactive: text.optional() })
      .prefault({}),
    couponValidDays: days.default(7),
    /** Days before a visitor who closed the email form sees it again. */
    emailFormRepeatDays: days.default(30),
  })
  .prefault({});

const subscriptionsSchema = z
  .strictObject({
    intervalsDays: z.array(days).min(1).default([30, 60, 90]),
    discountPercent: z.number().min(0).max(100).default(0),
    noticeDays: days.default(3),
    /** Days a renewal waits when a product is missing. */
    postponeDays: days.default(7),
    retry: z.strictObject({ attempts: days.default(3), overDays: days.default(7) }).prefault({}),
    mandateVersion: text.default("1"),
  })
  .prefault({});

const economicsSchema = z
  .strictObject({
    paymentFeePercent: z.number().nonnegative().default(1.5),
    paymentFeeFixed: amount.default(0.25),
    returnAllowancePercent: z.number().min(0).max(100).default(5),
    targetProfitPerOrder: amount.default(0),
    breakEvenRoasAlert: z.number().positive().default(2.5),
    marginFloorPercent: z.number().min(0).max(100).default(20),
  })
  .prefault({});

/** The fields of `email`, next to the settings of each email integration. */
const emailFields = {
  /** Who sends the emails: "none" or the name of an integration. */
  adapterKey: text.default("none"),
  /** The address emails come from; the support address by default. */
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

/** How long personal data is kept. */
const retentionSchema = z
  .strictObject({
    emailDays: days.default(30),
    eventDays: days.default(30),
    webhookDays: days.default(30),
    /** After the invitation expires. */
    reviewInviteDays: days.default(30),
    /** After the code expires. */
    couponDays: days.default(90),
    attributionDays: days.default(90),
    /** Carts that never became an order. */
    abandonedCartDays: days.default(90),
    privacyRequestDays: days.default(1095),
    /** Proofs of consent. */
    consentDays: days.default(1825),
    orders: z
      .strictObject({
        /** Deletes the orders whose period has ended, every night. It cannot be undone. */
        automatic: z.boolean().default(false),
        /** Full years after the last change of an order. The law of the country sets the minimum. */
        years: z.number().int().min(1).max(50).default(10),
      })
      .prefault({}),
  })
  .prefault({});

const flagsSchema = z
  .strictObject({
    reviews: z.boolean().default(true),
    affiliates: z.boolean().default(false),
    subscriptions: z.boolean().default(false),
    oneClickBuy: z.boolean().default(false),
  })
  .prefault({});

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

/**
 * Build the schema of everything that makes one store different from another, without any
 * secret.
 *
 * @param integrations The integrations the store lists, whose settings the config may hold.
 * @returns The schema.
 */
function configSchema(integrations: readonly AnyIntegration[]) {
  // The type of the settings is checked where the config is written: see `StoreConfigInput`.
  const settings = (family: IntegrationFamily) =>
    Object.fromEntries(
      integrations
        .filter((integration) => integration.family === family)
        .map((integration) => [integration.name, integration.settings.optional()]),
    ) as Record<never, never>;
  return z
    .strictObject({
      identity: identitySchema,
      defaultRegion: text,
      defaultLocale: localeSchema,
      locales: z.array(localeSchema).min(1),
      regions: z.array(regionSchema).min(1),
      payments: z.strictObject({ ...paymentsFields, ...settings("payments") }),
      supplier: z.strictObject({
        adapterKey: text,
        name: text,
        shipFromCountry: countryCodeSchema,
        /** What the adapter needs to know, such as an account number. Never a secret. */
        settings: z.record(z.string(), z.unknown()).default({}),
        credentialsEnv: z.array(secretName).default([]),
        /** Failed calls before an order waits for an operator. */
        handoffAttempts: z.number().int().positive().default(3),
        /** Hours after which an order that waits raises an alert. */
        alertAfterHours: hours.default(12),
      }),
      shipping: shippingSchema,
      returns: returnsSchema,
      links: linksSchema,
      promotions: z
        .strictObject({ secondCode: z.enum(["replace", "refuse"]).default("replace") })
        .prefault({}),
      affiliates: affiliatesSchema,
      lifecycle: lifecycleSchema,
      subscriptions: subscriptionsSchema,
      economics: economicsSchema,
      email: z.strictObject({ ...emailFields, ...settings("email") }).prefault({}),
      marketing: z.strictObject({ ...marketingFields, ...settings("marketing") }).prefault({}),
      analytics: z.strictObject({ ...analyticsFields, ...settings("analytics") }).prefault({}),
      consent: z
        .strictObject({
          /** Days before the visitor's choice of trackers is asked again. */
          validDays: days.default(182),
          /** What visitors are asked for, besides what the integrations of the store need. */
          purposes: z.array(z.enum(CONSENT_PURPOSES)).default([]),
        })
        .prefault({}),
      retention: retentionSchema,
      flags: flagsSchema,
      security: securitySchema,
      cache: cacheSchema,
    })
    .superRefine((config, ctx) => {
      const report = (path: (string | number)[], message: string) =>
        ctx.addIssue({ code: "custom", path, message });

      if (!config.regions.some((region) => region.id === config.defaultRegion)) {
        report(["defaultRegion"], "must be the id of one of the regions");
      }
      if (!config.locales.includes(config.defaultLocale)) {
        report(["defaultLocale"], "must be one of the locales");
      }

      const seen = new Set<string>();
      config.regions.forEach((region, index) => {
        if (!config.locales.includes(region.defaultLocale)) {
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
        const providers = region.paymentProviders ?? config.payments.providers;
        if (!providers) report(["payments", "providers"], "is required");
        if (providers?.includes("stripe") && !config.payments.stripe) {
          report(["payments", "stripe"], `is required by region ${region.id}`);
        }
      });

      const [first, second, third] = config.lifecycle.abandonedCartHours;
      if (!(first < second && second < third)) {
        report(["lifecycle", "abandonedCartHours"], "must increase from one step to the next");
      }
      activate(config, integrations, report);
      // The events tell what was already sent, so they must outlive every delay counted from them.
      const { lostCartDays, browseAbandonedHours, browseRepeatDays } = config.lifecycle;
      const eventDays = Math.max(lostCartDays, browseAbandonedHours / 24, browseRepeatDays) + 3;
      if (config.retention.eventDays < eventDays) {
        report(
          ["retention", "eventDays"],
          `must be at least ${eventDays} with these lifecycle delays`,
        );
      }
      if (config.retention.abandonedCartDays < lostCartDays + 3) {
        report(["retention", "abandonedCartDays"], "must be longer than lifecycle.lostCartDays");
      }
      if (config.affiliates.payouts.providers.includes("STRIPE") && !config.payments.stripe) {
        report(["payments", "stripe"], "is required to pay affiliates with STRIPE");
      }
      if (config.flags.oneClickBuy && !config.payments.stripe) {
        report(["payments", "stripe"], "is required when flags.oneClickBuy is on");
      }
      if (config.flags.subscriptions && !config.payments.stripe) {
        report(["payments", "stripe"], "is required when flags.subscriptions is on");
      }
    });
}

type ConfigSchema = ReturnType<typeof configSchema>;
type ParsedConfig = z.output<ConfigSchema>;

/** The payment providers that come with Moduler, and the start of Medusa's own ids. */
const BUILT_IN_PAYMENT = /^(system|stripe|pp_.+)$/;

/**
 * Find the integrations a config uses, with their settings.
 *
 * @param config The config, once parsed.
 * @param integrations The integrations the store lists.
 * @param report Called with each problem and the key it is about.
 * @returns The integrations in use.
 */
function activate(
  config: ParsedConfig,
  integrations: readonly AnyIntegration[],
  report: (path: (string | number)[], message: string) => void,
): ActiveIntegration[] {
  const settingsAt = ({ family, name }: AnyIntegration) =>
    (config[family] as Readonly<Record<string, unknown>>)[name];
  const countries = config.regions.flatMap((region) => region.countries);
  const wanted: Record<IntegrationFamily, { key: string; names: readonly string[] }> = {
    email: { key: "adapterKey", names: [config.email.adapterKey] },
    marketing: { key: "adapterKey", names: [config.marketing.adapterKey] },
    analytics: { key: "adapterKeys", names: config.analytics.adapterKeys },
    payments: {
      key: "providers",
      names: [
        ...(config.payments.providers ?? []),
        ...config.regions.flatMap((region) => region.paymentProviders ?? []),
        ...(config.affiliates.payouts.providers.includes("PAYPAL") ? ["paypal"] : []),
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

/** A complete config: every default is applied, and each region knows how it is paid. */
export type StoreConfig = Omit<ParsedConfig, "regions"> & {
  regions: (Omit<ParsedConfig["regions"][number], "paymentProviders"> & {
    paymentProviders: string[];
  })[];
  /** The integrations the store uses, with everything the apps need to know about them. */
  integrations: readonly ActiveIntegration[];
};

type BaseInput = z.input<ConfigSchema>;

/** The settings a config may hold for the integrations of a family. */
type SettingsInput<
  Integrations extends readonly AnyIntegration[],
  Family extends IntegrationFamily,
> = {
  [One in Extract<Integrations[number], { family: Family }> as One["name"]]?: z.input<
    One["settings"]
  >;
};

/** What a store developer writes, with the settings of the integrations they list. */
export type StoreConfigInput<Integrations extends readonly AnyIntegration[] = []> = Omit<
  BaseInput,
  IntegrationFamily
> & {
  payments: BaseInput["payments"] & SettingsInput<Integrations, "payments">;
} & {
  [Family in Exclude<IntegrationFamily, "payments">]?: BaseInput[Family] &
    SettingsInput<Integrations, Family>;
};

/** Raised at boot when the store config or its secrets are incomplete. */
export class StoreConfigError extends Error {
  /**
   * @param problems One line per invalid key, each starting with the key's path.
   */
  constructor(readonly problems: readonly string[]) {
    super(`Invalid store config:\n${problems.map((problem) => `  - ${problem}`).join("\n")}`);
    this.name = "StoreConfigError";
  }
}

/** Start of the name of every variable that sets a value of the store config. */
const VARIABLE_PREFIX = "STORE";

/**
 * List the environment variables that set a value of the store config, such as
 * `STORE_IDENTITY_NAME` for `identity.name`.
 *
 * @param integrations The integrations the store lists.
 * @returns The variables, in the order of the config.
 */
export function storeVariables(
  integrations: readonly AnyIntegration[] = [],
): EnvironmentVariable[] {
  return listVariables(configSchema(integrations), VARIABLE_PREFIX);
}

/**
 * Validate a store config and apply the defaults. A `STORE_…` environment variable wins over
 * the value written in the config, so that one image can serve several stores.
 *
 * @param input The config written by the store developer.
 * @param integrations The integrations the store can use; the config names those it does use.
 * @param env The environment, `process.env` by default.
 * @returns The complete config.
 * @throws {StoreConfigError} If a key is missing or invalid; the message names each key, and
 *   the variable that set it.
 */
export function defineStoreConfig<const Integrations extends readonly AnyIntegration[] = []>(
  input: NoInfer<StoreConfigInput<Integrations>>,
  integrations: Integrations = [] as unknown as Integrations,
  env: Readonly<Record<string, string | undefined>> = process.env,
): StoreConfig {
  const { value, used } = applyVariables(input, storeVariables(integrations), env);
  const result = configSchema(integrations).safeParse(value);
  if (!result.success) {
    throw new StoreConfigError(
      result.error.issues.map((issue) => {
        const path = issue.path.join(".");
        const source = [...used].find(([key]) => path === key || path.startsWith(`${key}.`))?.[1];
        return `${path || "config"}: ${issue.message}${source ? ` (from ${source})` : ""}`;
      }),
    );
  }
  const { regions, ...config } = result.data;
  return {
    ...config,
    regions: regions.map((region) => ({
      ...region,
      paymentProviders: region.paymentProviders ?? config.payments.providers!,
    })),
    // Its problems were reported by the schema.
    integrations: activate(result.data, integrations, () => undefined),
  };
}

/**
 * Get the address of a store.
 *
 * @param config The store config.
 * @returns The address, without a final slash; HTTPS everywhere but on the developer's machine.
 */
export function storeUrl(config: { identity: Pick<StoreConfig["identity"], "domain"> }): string {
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
 * List what a store has to ask its visitors. Nothing is asked when nothing needs it.
 *
 * @param config The store config.
 * @returns The purposes, in the order they are shown.
 */
export function consentPurposes(
  config: Pick<StoreConfig, "integrations" | "flags" | "consent">,
): ConsentPurpose[] {
  const { integrations, flags, consent } = config;
  const needed = new Set<ConsentPurpose>([
    ...consent.purposes,
    ...integrations.flatMap(({ purposes }) => purposes),
    // Browsing that starts a campaign, and the partner who sent the visitor.
    ...(integrations.some(({ family }) => family === "marketing") || flags.affiliates
      ? (["MARKETING"] as const)
      : []),
  ]);
  return CONSENT_PURPOSES.filter((purpose) => needed.has(purpose));
}

/**
 * List the environment variables the backend needs for a config.
 *
 * @param config The validated store config.
 * @returns The variable names, without duplicates.
 */
export function requiredSecrets(config: StoreConfig): string[] {
  const { payments, supplier, affiliates, integrations } = config;
  const names = [
    "DATABASE_URL",
    "JWT_SECRET",
    "COOKIE_SECRET",
    "MODULER_SIGNING_SECRET",
    "MODULER_ENCRYPTION_KEY",
    ...supplier.credentialsEnv,
    ...integrations.flatMap(({ secrets }) => secrets),
  ];
  if (payments.stripe) names.push(payments.stripe.secretKeyEnv, payments.stripe.webhookSecretEnv);
  if (affiliates.payouts.providers.includes("PAYPAL")) names.push("PAYPAL_PAYOUTS_WEBHOOK_ID");
  if (affiliates.payouts.providers.includes("STRIPE")) names.push("STRIPE_CONNECT_WEBHOOK_SECRET");
  return [...new Set(names)];
}

/**
 * Check that every secret a config needs is set.
 *
 * @param config The validated store config.
 * @param env The environment to read, usually `process.env`.
 * @throws {StoreConfigError} If a variable is missing or empty; the message names it.
 */
export function assertSecrets(
  config: StoreConfig,
  env: Readonly<Record<string, string | undefined>>,
): void {
  const missing = requiredSecrets(config).filter((name) => !env[name]?.trim());
  if (missing.length > 0) {
    throw new StoreConfigError(missing.map((name) => `${name}: environment variable is not set`));
  }
}
