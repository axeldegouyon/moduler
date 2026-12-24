import { z } from "zod";
import { countryCodeSchema, currencyCodeSchema, localeSchema } from "./money.js";

const text = z.string().trim().min(1);
const amount = z.number().nonnegative();
const days = z.number().int().positive();
const hours = z.number().positive();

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
  paymentProviders: z.array(text).min(1),
});

const paymentsSchema = z.strictObject({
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
    reviewRequestDays: days.default(14),
    repurchaseDays: days.default(30),
    inactivityDays: days.default(30),
    inactivityOfferDays: days.default(7),
    suppressAfterDays: days.default(90),
    couponTemplates: z
      .strictObject({ cartAbandoned: text.optional(), customerInactive: text.optional() })
      .prefault({}),
    couponValidDays: days.default(7),
  })
  .prefault({});

const subscriptionsSchema = z
  .strictObject({
    intervalsDays: z.array(days).min(1).default([30, 60, 90]),
    discountPercent: z.number().min(0).max(100).default(0),
    noticeDays: days.default(3),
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

const analyticsSchema = z
  .strictObject({
    umami: z.strictObject({ scriptUrl: z.url(), websiteId: text }).optional(),
    metaPixelId: text.optional(),
    dittofeed: z
      .strictObject({
        url: z.url(),
        workspaceId: text,
        /** Opt-in subscription group of every marketing message; `setupDittofeed` creates it. */
        marketingGroupId: z.uuidv4("must be a version 4 UUID, which `uuidgen` makes"),
        writeKeyEnv: secretName.default("DITTOFEED_WRITE_KEY"),
        adminKeyEnv: secretName.default("DITTOFEED_ADMIN_KEY"),
      })
      .optional(),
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
  })
  .prefault({});

/** Everything that makes one store different from another, without any secret. */
export const storeConfigSchema = z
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
      credentialsEnv: z.array(secretName).default([]),
    }),
    shipping: shippingSchema,
    returns: returnsSchema,
    promotions: z
      .strictObject({ secondCode: z.enum(["replace", "refuse"]).default("replace") })
      .prefault({}),
    affiliates: affiliatesSchema,
    lifecycle: lifecycleSchema,
    subscriptions: subscriptionsSchema,
    economics: economicsSchema,
    analytics: analyticsSchema,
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
      for (const provider of ["stripe", "paypal"] as const) {
        if (region.paymentProviders.includes(provider) && !config.payments[provider]) {
          report(["payments", provider], `is required by region ${region.id}`);
        }
      }
    });

    const [first, second, third] = config.lifecycle.abandonedCartHours;
    if (!(first < second && second < third)) {
      report(["lifecycle", "abandonedCartHours"], "must increase from one step to the next");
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

export type StoreConfig = z.output<typeof storeConfigSchema>;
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

/**
 * Validate a store config and apply the defaults.
 *
 * @param input The config written by the store developer.
 * @returns The complete config.
 * @throws {StoreConfigError} If a key is missing or invalid; the message names each key.
 */
export function defineStoreConfig(input: StoreConfigInput): StoreConfig {
  const result = storeConfigSchema.safeParse(input);
  if (!result.success) {
    throw new StoreConfigError(
      result.error.issues.map((issue) => `${issue.path.join(".") || "config"}: ${issue.message}`),
    );
  }
  return result.data;
}

/**
 * List the environment variables the backend needs for a config.
 *
 * @param config The validated store config.
 * @returns The variable names, without duplicates.
 */
export function requiredSecrets(config: StoreConfig): string[] {
  const { payments, supplier, flags, analytics, affiliates } = config;
  const names = [
    "DATABASE_URL",
    "JWT_SECRET",
    "COOKIE_SECRET",
    "MODULER_SIGNING_SECRET",
    "MODULER_ENCRYPTION_KEY",
    ...supplier.credentialsEnv,
  ];
  if (payments.stripe) names.push(payments.stripe.secretKeyEnv, payments.stripe.webhookSecretEnv);
  if (payments.paypal) names.push(payments.paypal.secretEnv, payments.paypal.webhookIdEnv);
  if (affiliates.payouts.providers.includes("PAYPAL")) names.push("PAYPAL_PAYOUTS_WEBHOOK_ID");
  if (affiliates.payouts.providers.includes("STRIPE")) names.push("STRIPE_CONNECT_WEBHOOK_SECRET");
  if (analytics.dittofeed) {
    names.push(analytics.dittofeed.writeKeyEnv, analytics.dittofeed.adminKeyEnv);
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
