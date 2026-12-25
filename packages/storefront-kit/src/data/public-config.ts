import { consentPurposes, type StoreConfig, storeUrl } from "@modulerjs/config";
import type { TrackingPurpose } from "@modulerjs/config/browser";

/** The part of the store config the browser may read. */
export interface PublicConfig {
  storeName: string;
  storeUrl: string;
  supportEmail: string;
  locales: string[];
  defaultLocale: string;
  regions: {
    id: string;
    currency: string;
    countries: string[];
    defaultLocale: string;
    paymentProviders: string[];
  }[];
  stripe: { publishableKey: string; configuration: string | null } | null;
  /** What the component of each payment integration needs, by name. */
  paymentSettings: Record<string, Readonly<Record<string, unknown>>>;
  payLaterMinimum: number | null;
  returnDays: number;
  freeOver: Record<string, number>;
  subscriptions: { intervalsDays: number[]; discountPercent: number } | null;
  /** The tools that measure visits in the browser, with what their scripts need. */
  trackers: { name: string; settings: Readonly<Record<string, unknown>> }[];
  /** What the visitor is asked, in this order. Empty when nothing needs their consent. */
  consentPurposes: TrackingPurpose[];
  /** The purposes of the tools that receive the browsing events from the backend. */
  serverPurposes: TrackingPurpose[];
  flags: { reviews: boolean; affiliates: boolean; oneClickBuy: boolean };
  attributionDays: number;
  /** How long a sign-in link works. */
  signInMinutes: number;
  /** Days before the choice of trackers is asked again. */
  consentDays: number;
  /** Days before the email form is shown again. */
  emailFormRepeatDays: number;
}

/**
 * Pick what the browser may read from the store config.
 *
 * @param config The store config.
 * @returns The public part, listed key by key so that nothing else ever leaks.
 */
export function toPublicConfig(config: StoreConfig): PublicConfig {
  const { identity, payments, flags, subscriptions } = config;
  return {
    storeName: identity.name,
    storeUrl: storeUrl(config),
    supportEmail: identity.supportEmail,
    locales: config.locales,
    defaultLocale: config.defaultLocale,
    regions: config.regions.map((region) => ({
      id: region.id,
      currency: region.currency,
      countries: region.countries,
      defaultLocale: region.defaultLocale,
      paymentProviders: region.paymentProviders,
    })),
    stripe: payments.stripe
      ? {
          publishableKey: payments.stripe.publishableKey,
          configuration: payments.stripe.paymentMethodConfiguration ?? null,
        }
      : null,
    paymentSettings: Object.fromEntries(
      browserPartsOf(config, "payments").map(({ name, settings }) => [name, settings]),
    ),
    payLaterMinimum: payments.payLaterMinimum ?? null,
    returnDays: config.returns.windowDays,
    freeOver: config.shipping.freeOver as Record<string, number>,
    subscriptions: flags.subscriptions
      ? {
          intervalsDays: subscriptions.intervalsDays,
          discountPercent: subscriptions.discountPercent,
        }
      : null,
    trackers: browserPartsOf(config, "analytics"),
    consentPurposes: consentPurposes(config).map(nameOf),
    serverPurposes: serverPurposesOf(config),
    flags: {
      reviews: flags.reviews,
      affiliates: flags.affiliates,
      oneClickBuy: flags.oneClickBuy,
    },
    attributionDays: config.affiliates.attributionWindowDays,
    signInMinutes: config.links.signInMinutes,
    consentDays: config.consent.validDays,
    emailFormRepeatDays: config.lifecycle.emailFormRepeatDays,
  };
}

/** @param purpose A purpose, as the backend names it. @returns Its name in the browser. */
const nameOf = (purpose: string) => purpose.toLowerCase() as TrackingPurpose;

/** @param config The store config. @param family A family. @returns What its scripts receive. */
function browserPartsOf({ integrations }: StoreConfig, family: "analytics" | "payments") {
  return integrations.flatMap(({ family: own, name, browserSettings }) =>
    own === family && browserSettings ? [{ name, settings: browserSettings }] : [],
  );
}

/**
 * List what the browsing events serve once the backend has them.
 *
 * @param config The store config.
 * @returns The purposes: marketing whenever visitors are asked for it, because campaigns and
 *   webhooks use the events, and analytics only when a tool receives them.
 */
export function serverPurposesOf(config: StoreConfig): TrackingPurpose[] {
  const isMeasured = config.integrations.some(
    ({ receivesEvents, purposes }) => receivesEvents && purposes.includes("ANALYTICS"),
  );
  return consentPurposes(config)
    .filter((purpose) => purpose === "MARKETING" || isMeasured)
    .map(nameOf);
}

/**
 * Find the market of a locale. `fr-BE` is the region that delivers to Belgium; a locale
 * without a country is the region that uses it by default.
 *
 * @param config The regions and the default one, public or not.
 * @param locale The locale of the page.
 * @returns The region, the first one when nothing matches.
 */
export function regionOf<T extends { id: string; countries: string[]; defaultLocale: string }>(
  config: { regions: T[]; defaultRegion?: string },
  locale: string,
): T {
  const country = locale.split("-")[1]?.toLowerCase();
  const { regions, defaultRegion } = config;
  const main = regions.find((region) => region.id === defaultRegion) ?? regions[0]!;
  if (country) return regions.find((region) => region.countries.includes(country)) ?? main;
  if (main.defaultLocale === locale) return main;
  return regions.find((region) => region.defaultLocale === locale) ?? main;
}
