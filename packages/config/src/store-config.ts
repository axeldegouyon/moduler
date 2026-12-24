import { z } from "zod";
import { applyVariables, type EnvironmentVariable, listVariables } from "./environment.js";
import { countryCodeSchema, currencyCodeSchema, localeSchema } from "./money.js";

const text = z.string().trim().min(1);
const amount = z.number().nonnegative();
const days = z.number().int().positive();
const hours = z.number().positive();

/** An address without a path, such as `https://stats.example.com`. */
const origin = z
  .string()
  .regex(/^https?:\/\/[a-z0-9.*-]+(:\d+)?$/, "must be an address without a path");

/** Name of an environment variable; the config never holds the secret itself. */
const secretName = z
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

const paymentsSchema = z.strictObject({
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
  paypal: z
    .strictObject({
      clientId: text,
      environment: z.enum(["sandbox", "live"]),
      secretEnv: secretName.default("PAYPAL_CLIENT_SECRET"),
      webhookIdEnv: secretName.default("PAYPAL_WEBHOOK_ID"),
    })
    .optional(),
  /** Cart value above which the buy-now-pay-later method is offered. */
  payLaterMinimum: amount.optional(),
});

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

/** The free settings of an adapter the store installs itself. */
const settings = z.record(z.string(), z.unknown()).default({});

const emailSchema = z
  .strictObject({
    /** "none", "smtp", "dittofeed", or a mailer the store installs. */
    adapterKey: text.default("none"),
    /** The address emails come from; the support address by default. */
    fromAddress: z.email().optional(),
    smtp: z
      .strictObject({
        host: text,
        port: z.number().int().min(1).max(65_535).default(587),
        /** Without a user, the server must accept emails from this address. */
        user: text.optional(),
        /** TLS from the first byte, usually on port 465. Otherwise STARTTLS is required. */
        implicitTls: z.boolean().default(false),
        /** Allows a server without encryption. Only for a test server on the same machine. */
        allowPlainText: z.boolean().default(false),
        passwordEnv: secretName.default("SMTP_PASSWORD"),
      })
      .optional(),
    settings,
    credentialsEnv: z.array(secretName).default([]),
  })
  .prefault({});

const marketingSchema = z
  .strictObject({
    /** "none", "dittofeed", or a tool the store installs. */
    adapterKey: text.default("none"),
    settings,
    credentialsEnv: z.array(secretName).default([]),
  })
  .prefault({});

/** The store's Dittofeed, used by the email and the marketing adapters of the same name. */
const dittofeedSchema = z.strictObject({
  url: z.url(),
  workspaceId: text,
  /** Opt-in subscription group of every marketing message; `npm run emails` creates it. */
  marketingGroupId: z.uuidv4("must be a version 4 UUID, which `uuidgen` makes"),
  writeKeyEnv: secretName.default("DITTOFEED_WRITE_KEY"),
  adminKeyEnv: secretName.default("DITTOFEED_ADMIN_KEY"),
});

const analyticsSchema = z
  .strictObject({
    /** What measures the visits: "none", "umami", or a tracker the store installs. */
    adapterKey: text.default("none"),
    umami: z.strictObject({ scriptUrl: z.url(), websiteId: text }).optional(),
    /** Settings of an installed tracker. The browser receives them: never put a secret here. */
    settings,
    /** Where an installed tracker loads its script from and sends its data to. */
    origins: z.array(origin).default([]),
    metaPixelId: text.optional(),
    /** Version of Meta's API, such as `v27.0`; Meta retires each one after about two years. */
    metaApiVersion: z
      .string()
      .regex(/^v\d+\.\d+$/)
      .default("v27.0"),
    /** The server-side sinks the store installs and turns on. */
    sinks: z.array(text).default([]),
    credentialsEnv: z.array(secretName).default([]),
  })
  .prefault({});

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
    metaCapi: z.boolean().default(false),
    reviews: z.boolean().default(true),
    affiliates: z.boolean().default(false),
    subscriptions: z.boolean().default(false),
    oneClickBuy: z.boolean().default(false),
    sessionReplay: z.boolean().default(false),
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

/** The sinks that Moduler turns on by itself; the table of deliveries keeps their names. */
const RESERVED_SINKS = new Set(["email", "marketing", "meta", "webhook"]);

/** Everything that makes one store different from another, without any secret. */
const storeConfigSchema = z
  .strictObject({
    identity: identitySchema,
    defaultRegion: text,
    defaultLocale: localeSchema,
    locales: z.array(localeSchema).min(1),
    regions: z.array(regionSchema).min(1),
    payments: paymentsSchema,
    supplier: z.strictObject({
      adapterKey: text,
      name: text,
      shipFromCountry: countryCodeSchema,
      /** What the adapter needs to know, such as an account number. Never a secret. */
      settings,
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
    email: emailSchema,
    marketing: marketingSchema,
    dittofeed: dittofeedSchema.optional(),
    analytics: analyticsSchema,
    consent: z
      .strictObject({
        /** Days before the visitor's choice of trackers is asked again. */
        validDays: days.default(182),
      })
      .prefault({}),
    retention: retentionSchema,
    flags: flagsSchema,
    security: securitySchema,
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
      for (const provider of ["stripe", "paypal"] as const) {
        if (providers?.includes(provider) && !config.payments[provider]) {
          report(["payments", provider], `is required by region ${region.id}`);
        }
      }
    });

    const [first, second, third] = config.lifecycle.abandonedCartHours;
    if (!(first < second && second < third)) {
      report(["lifecycle", "abandonedCartHours"], "must increase from one step to the next");
    }
    if (config.email.adapterKey === "smtp" && !config.email.smtp) {
      report(["email", "smtp"], 'is required when email.adapterKey is "smtp"');
    }
    for (const section of ["email", "marketing"] as const) {
      if (config[section].adapterKey === "dittofeed" && !config.dittofeed) {
        report(["dittofeed"], `is required when ${section}.adapterKey is "dittofeed"`);
      }
    }
    if (config.analytics.adapterKey === "umami" && !config.analytics.umami) {
      report(["analytics", "umami"], 'is required when analytics.adapterKey is "umami"');
    }
    for (const name of config.analytics.sinks) {
      if (RESERVED_SINKS.has(name)) {
        report(["analytics", "sinks"], `"${name}" is a name of Moduler`);
      }
    }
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
    if (config.flags.metaCapi && !config.analytics.metaPixelId) {
      report(["analytics", "metaPixelId"], "is required when flags.metaCapi is on");
    }
    for (const provider of config.affiliates.payouts.providers) {
      const key = provider === "PAYPAL" ? "paypal" : "stripe";
      if (!config.payments[key]) {
        report(["payments", key], `is required to pay affiliates with ${provider}`);
      }
    }
    if (config.flags.oneClickBuy && !config.payments.stripe) {
      report(["payments", "stripe"], "is required when flags.oneClickBuy is on");
    }
    if (config.flags.subscriptions && !config.payments.stripe) {
      report(["payments", "stripe"], "is required when flags.subscriptions is on");
    }
  });

type ParsedConfig = z.output<typeof storeConfigSchema>;

/** A complete config: every default is applied, and each region knows how it is paid. */
export type StoreConfig = Omit<ParsedConfig, "regions"> & {
  regions: (Omit<ParsedConfig["regions"][number], "paymentProviders"> & {
    paymentProviders: string[];
  })[];
};
export type StoreConfigInput = z.input<typeof storeConfigSchema>;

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
 * @returns The variables, in the order of the config.
 */
export function storeVariables(): EnvironmentVariable[] {
  return listVariables(storeConfigSchema, VARIABLE_PREFIX);
}

/**
 * Validate a store config and apply the defaults. A `STORE_…` environment variable wins over
 * the value written in the config, so that one image can serve several stores.
 *
 * @param input The config written by the store developer.
 * @param env The environment, `process.env` by default.
 * @returns The complete config.
 * @throws {StoreConfigError} If a key is missing or invalid; the message names each key, and
 *   the variable that set it.
 */
export function defineStoreConfig(
  input: StoreConfigInput,
  env: Readonly<Record<string, string | undefined>> = process.env,
): StoreConfig {
  const { value, used } = applyVariables(input, storeVariables(), env);
  const result = storeConfigSchema.safeParse(value);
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

/** Medusa's id of the payment providers that Moduler names. */
const PAYMENT_PROVIDERS: Readonly<Record<string, string>> = {
  stripe: "pp_stripe_stripe",
  paypal: "pp_paypal_paypal",
  system: "pp_system_default",
};

/**
 * Get Medusa's id of a payment provider.
 *
 * @param name The name in the store config.
 * @returns The id; a name Moduler does not know is already Medusa's id.
 */
export function paymentProviderId(name: string): string {
  return PAYMENT_PROVIDERS[name] ?? name;
}

/**
 * List the environment variables the backend needs for a config.
 *
 * @param config The validated store config.
 * @returns The variable names, without duplicates.
 */
export function requiredSecrets(config: StoreConfig): string[] {
  const { payments, supplier, flags, email, marketing, dittofeed, analytics, affiliates } = config;
  const names = [
    "DATABASE_URL",
    "JWT_SECRET",
    "COOKIE_SECRET",
    "MODULER_SIGNING_SECRET",
    "MODULER_ENCRYPTION_KEY",
    ...supplier.credentialsEnv,
    ...email.credentialsEnv,
    ...marketing.credentialsEnv,
    ...analytics.credentialsEnv,
  ];
  if (payments.stripe) names.push(payments.stripe.secretKeyEnv, payments.stripe.webhookSecretEnv);
  if (payments.paypal) names.push(payments.paypal.secretEnv, payments.paypal.webhookIdEnv);
  if (affiliates.payouts.providers.includes("PAYPAL")) names.push("PAYPAL_PAYOUTS_WEBHOOK_ID");
  if (affiliates.payouts.providers.includes("STRIPE")) names.push("STRIPE_CONNECT_WEBHOOK_SECRET");
  if (email.adapterKey === "smtp" && email.smtp?.user) names.push(email.smtp.passwordEnv);
  if (dittofeed && [email.adapterKey, marketing.adapterKey].includes("dittofeed")) {
    names.push(dittofeed.writeKeyEnv, dittofeed.adminKeyEnv);
  }
  if (flags.metaCapi) names.push("META_CAPI_ACCESS_TOKEN");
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
