import { type StoreConfig, storeUrl } from "@moduler/config";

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
  paypal: { clientId: string } | null;
  payLaterMinimum: number | null;
  returnDays: number;
  freeOver: Record<string, number>;
  subscriptions: { intervalsDays: number[]; discountPercent: number } | null;
  analytics: {
    /** The tracker of the store: "none", "umami", or one it installs. */
    adapterKey: string;
    umami: { scriptUrl: string; websiteId: string } | null;
    /** What an installed tracker needs to know. */
    settings: Record<string, unknown>;
    metaPixelId: string | null;
    /** Whether the backend passes events on to an analytics tool. */
    hasServerSinks: boolean;
  };
  flags: { reviews: boolean; affiliates: boolean; oneClickBuy: boolean; sessionReplay: boolean };
  attributionDays: number;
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
  const { identity, payments, analytics, flags, subscriptions } = config;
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
    paypal: payments.paypal ? { clientId: payments.paypal.clientId } : null,
    payLaterMinimum: payments.payLaterMinimum ?? null,
    returnDays: config.returns.windowDays,
    freeOver: config.shipping.freeOver as Record<string, number>,
    subscriptions: flags.subscriptions
      ? {
          intervalsDays: subscriptions.intervalsDays,
          discountPercent: subscriptions.discountPercent,
        }
      : null,
    analytics: {
      adapterKey: analytics.adapterKey,
      umami: analytics.umami ?? null,
      settings: analytics.settings,
      metaPixelId: flags.metaCapi ? (analytics.metaPixelId ?? null) : null,
      hasServerSinks: analytics.sinks.length > 0,
    },
    flags: {
      reviews: flags.reviews,
      affiliates: flags.affiliates,
      oneClickBuy: flags.oneClickBuy,
      sessionReplay: flags.sessionReplay,
    },
    attributionDays: config.affiliates.attributionWindowDays,
    consentDays: config.consent.validDays,
    emailFormRepeatDays: config.lifecycle.emailFormRepeatDays,
  };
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
