import type { StoreConfig } from "@moduler/config";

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
  umami: { scriptUrl: string; websiteId: string } | null;
  metaPixelId: string | null;
  flags: { reviews: boolean; affiliates: boolean; oneClickBuy: boolean; sessionReplay: boolean };
  attributionDays: number;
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
    umami: analytics.umami ?? null,
    metaPixelId: flags.metaCapi ? (analytics.metaPixelId ?? null) : null,
    flags: {
      reviews: flags.reviews,
      affiliates: flags.affiliates,
      oneClickBuy: flags.oneClickBuy,
      sessionReplay: flags.sessionReplay,
    },
    attributionDays: config.affiliates.attributionWindowDays,
  };
}

/** @param config The store config. @returns The store's address, without a final slash. */
export function storeUrl(config: Pick<StoreConfig, "identity">): string {
  const { domain } = config.identity;
  return `${domain.startsWith("localhost") ? "http" : "https"}://${domain}`;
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
