import { z } from "zod";
import type { BaseConfig } from "./store-config.js";
import { CONSENT_PURPOSES, type ConsentPurpose } from "./events.js";
import { countryCodeSchema, currencyCodeSchema } from "./money.js";
import { describeFields, type SchemaField, setAt } from "./schema.js";

const text = z.string().trim().min(1);
const amount = z.number().nonnegative();
const days = z.number().int().positive();
const hours = z.number().positive();

/** Who the store is. A new store has samples, which the operator replaces. */
const identitySchema = z
  .strictObject({
    name: text.default("Sample Store"),
    supportEmail: z.email().default("support@example.com"),
    legalEntity: z
      .strictObject({
        name: text.default("Sample Company"),
        address: text.default("1 Example Street, 75001 Paris, France"),
        country: countryCodeSchema.default("fr"),
        registrationNumber: text.optional(),
        vatNumber: text.optional(),
      })
      .prefault({}),
  })
  .prefault({});

const shippingPriceSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("pass_through") }),
  z.strictObject({
    type: z.literal("markup"),
    percent: z.number().nonnegative().default(0),
    fixed: amount.default(0),
  }),
  z.strictObject({ type: z.literal("flat"), amount }),
]);

const shippingSchema = z
  .strictObject({
    price: shippingPriceSchema.default({ type: "pass_through" }),
    /** Cart total from which shipping is free, per currency. */
    freeOver: z.record(currencyCodeSchema, amount).default({}),
    packagingAllowanceG: z.number().int().nonnegative().default(0),
    rateChangeAlertPercent: z.number().positive().default(10),
  })
  .prefault({});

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

/** @param zone A name such as `Europe/Paris`. @returns Whether it is a time zone. */
function isTimeZone(zone: string): boolean {
  try {
    return Boolean(new Intl.DateTimeFormat("en", { timeZone: zone }));
  } catch {
    return false;
  }
}

/** What the invoices of the store say, besides its identity. */
const invoicesSchema = z
  .strictObject({
    /** Decides the date of an invoice, and so the year of its number. */
    timeZone: text.refine(isTimeZone, "is not a time zone").default("Europe/Paris"),
    /** What the law asks for at the bottom of the document, such as a VAT exemption. */
    notes: text.max(500).optional(),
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
    /** What operators changed in the admin. */
    auditLogDays: days.default(365),
    /** Sign-ins and failed attempts. */
    authLogDays: days.default(183),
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

/** What an operator changes in the admin. The database holds every value, even a default one. */
const settingsSchema = z.strictObject({
  identity: identitySchema,
  flags: flagsSchema,
  shipping: shippingSchema,
  returns: returnsSchema,
  invoices: invoicesSchema,
  payments: z
    .strictObject({
      /** Cart value above which the buy-now-pay-later method is offered. */
      payLaterMinimum: amount.optional(),
    })
    .prefault({}),
  promotions: z
    .strictObject({ secondCode: z.enum(["replace", "refuse"]).default("replace") })
    .prefault({}),
  subscriptions: subscriptionsSchema,
  affiliates: affiliatesSchema,
  lifecycle: lifecycleSchema,
  /** The orders that cannot reach the supplier. */
  handoff: z
    .strictObject({
      /** Failed calls before an order waits for an operator. */
      attempts: z.number().int().positive().default(3),
      /** Hours after which an order that waits raises an alert. */
      alertAfterHours: hours.default(12),
    })
    .prefault({}),
  economics: economicsSchema,
  links: linksSchema,
  consent: z
    .strictObject({
      /** Days before the visitor's choice of trackers is asked again. */
      validDays: days.default(182),
      /** What visitors are asked for, besides what the integrations of the store need. */
      purposes: z.array(z.enum(CONSENT_PURPOSES)).default([]),
    })
    .prefault({}),
  retention: retentionSchema,
});

export type StoreSettings = z.output<typeof settingsSchema>;
/** The value of each setting, by its path, such as `returns.windowDays`. */
export type SettingValues = Readonly<Record<string, unknown>>;

export interface SettingDefinition extends SchemaField {
  /** What a new store starts with, or null. */
  default: unknown;
}

/** Raised when a value cannot be a setting of the store. */
export class SettingsError extends Error {
  /** @param problems One line per invalid setting, each starting with its path. */
  constructor(readonly problems: readonly string[]) {
    super(problems.join("; "));
    this.name = "SettingsError";
  }
}

/** Every setting, in the order the admin shows them. */
export const SETTINGS: readonly SettingDefinition[] = describeFields(settingsSchema).map(
  (field) => ({
    ...field,
    default: valueAt(settingsSchema.parse({}), field.key.split(".")) ?? null,
  }),
);

/** @param settings Settings. @param path The path of one. @returns Its value. */
function valueAt(settings: object, path: readonly string[]): unknown {
  return path.reduce<unknown>(
    (part, key) => (part as Record<string, unknown> | undefined)?.[key],
    settings,
  );
}

/** @returns The settings of a new store. */
export function defaultSettings(): StoreSettings {
  return settingsSchema.parse({});
}

/** @param settings Settings. @returns The value of each one, by its path; null when it has none. */
export function settingValues(settings: StoreSettings): Record<string, unknown> {
  return Object.fromEntries(
    SETTINGS.map(({ key }) => [key, valueAt(settings, key.split(".")) ?? null]),
  );
}

/** @param values Values by path. @returns The object they describe; a null value is left out. */
function nest(values: SettingValues): Record<string, unknown> {
  const root: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(values)) {
    if (value !== null && value !== undefined) setAt(root, key.split("."), value);
  }
  return root;
}

/**
 * Read stored values. One that is missing or that this version no longer accepts gets its
 * default, because a store must open after an update.
 *
 * @param values The stored values, by path.
 * @returns The settings, and the paths whose stored value was not accepted.
 */
export function readSettings(values: SettingValues): {
  settings: StoreSettings;
  refused: string[];
} {
  const known: Record<string, unknown> = {};
  const refused: string[] = [];
  for (const { key } of SETTINGS) {
    const value = values[key];
    if (value === null || value === undefined) continue;
    if (settingsSchema.safeParse(nest({ [key]: value })).success) known[key] = value;
    else refused.push(key);
  }
  return { settings: settingsSchema.parse(nest(known)), refused };
}

/**
 * Change settings, and check them together with the rest of the store.
 *
 * @param base What the code and the server say about the store.
 * @param current The settings before.
 * @param changes The new values, by path; null empties an optional one, or gives a default back.
 * @returns The settings after.
 * @throws {SettingsError} If a path is unknown or a value is refused; the message names each one.
 */
export function changeSettings(
  base: BaseConfig,
  current: StoreSettings,
  changes: SettingValues,
): StoreSettings {
  const known = new Set(SETTINGS.map(({ key }) => key));
  const unknown = Object.keys(changes).filter((key) => !known.has(key));
  if (unknown.length > 0) {
    throw new SettingsError(unknown.map((key) => `${key}: is not a setting`));
  }
  const result = settingsSchema.safeParse(nest({ ...settingValues(current), ...changes }));
  if (!result.success) {
    throw new SettingsError(
      result.error.issues.map(({ path, message }) => `${path.join(".")}: ${message}`),
    );
  }
  const problems = problemsOf(base, result.data, changes);
  if (problems.length > 0) throw new SettingsError(problems);
  return result.data;
}

/**
 * Check what a schema cannot: the settings that go together.
 *
 * @param base The rest of the store.
 * @param settings Valid settings.
 * @param changes What has just changed. What depends on the server is only checked there, so
 *   that a service that was removed does not block every other change.
 * @returns One line per problem.
 */
function problemsOf(base: BaseConfig, settings: StoreSettings, changes: SettingValues): string[] {
  const { lifecycle, retention } = settings;
  const problems: string[] = [];
  const [first, second, third] = lifecycle.abandonedCartHours;
  if (!(first < second && second < third)) {
    problems.push("lifecycle.abandonedCartHours: must increase from one step to the next");
  }
  // The events tell what was already sent, so they must outlive every delay counted from them.
  const { lostCartDays, browseAbandonedHours, browseRepeatDays } = lifecycle;
  const eventDays = Math.max(lostCartDays, browseAbandonedHours / 24, browseRepeatDays) + 3;
  if (retention.eventDays < eventDays) {
    problems.push(
      `retention.eventDays: must be at least ${Math.ceil(eventDays)} with these reminders`,
    );
  }
  if (retention.abandonedCartDays < lostCartDays + 3) {
    problems.push("retention.abandonedCartDays: must be longer than lifecycle.lostCartDays");
  }
  const currencies = new Set<string>(base.regions.map(({ currency }) => currency));
  for (const currency of Object.keys(changes["shipping.freeOver"] ?? {})) {
    if (!currencies.has(currency)) {
      problems.push(`shipping.freeOver: no region sells in ${currency}`);
    }
  }
  for (const flag of STRIPE_FLAGS) {
    if (changes[`flags.${flag}`] === true && !base.payments.stripe) {
      problems.push(`flags.${flag}: needs Stripe`);
    }
  }
  return problems;
}

/** The features that charge a card later, which only Stripe does here. */
export const STRIPE_FLAGS = ["subscriptions", "oneClickBuy"] as const;

/** Everything about a store: its code, its server and its settings. */
export type StoreConfig = BaseConfig & StoreSettings;

/** The settings the storefront reads. None of them is about costs or margins. */
export type PublicSettings = Pick<
  StoreSettings,
  | "identity"
  | "flags"
  | "returns"
  | "payments"
  | "subscriptions"
  | "affiliates"
  | "lifecycle"
  | "links"
  | "consent"
  | "retention"
> & { shipping: Pick<StoreSettings["shipping"], "freeOver"> };

/** What the storefront knows about a store. */
export type StorefrontConfig = BaseConfig & PublicSettings;

/**
 * Pick the settings that anyone may read.
 *
 * @param settings The settings.
 * @returns The public part, listed key by key so that nothing else ever leaks.
 */
export function publicSettings(settings: StoreSettings): PublicSettings {
  const { identity, flags, returns, payments, subscriptions, affiliates } = settings;
  const { lifecycle, links, consent, retention, shipping } = settings;
  return {
    identity,
    flags,
    returns,
    payments,
    subscriptions,
    affiliates,
    lifecycle: { ...lifecycle, couponTemplates: {} },
    links,
    consent,
    retention,
    shipping: { freeOver: shipping.freeOver },
  };
}

/**
 * Put the settings together with the rest of the store. A feature that needs Stripe stays off
 * without it, whatever the database says.
 *
 * @param base What the code and the server say about the store.
 * @param settings Its settings, all of them or those of the storefront.
 * @returns The whole config.
 */
export function withSettings<Settings extends PublicSettings>(
  base: BaseConfig,
  settings: Settings,
): BaseConfig & Settings {
  const hasStripe = base.payments.stripe !== undefined;
  const { flags } = settings;
  return {
    ...base,
    ...settings,
    identity: { ...base.identity, ...settings.identity },
    payments: { ...base.payments, ...settings.payments },
    flags: {
      ...flags,
      subscriptions: flags.subscriptions && hasStripe,
      oneClickBuy: flags.oneClickBuy && hasStripe,
    },
  };
}

/**
 * List what a store has to ask its visitors. Nothing is asked when nothing needs it.
 *
 * @param config The store config.
 * @returns The purposes, in the order they are shown.
 */
export function consentPurposes(
  config: Pick<StorefrontConfig, "integrations" | "flags" | "consent">,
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
