import {
  type BaseConfig,
  defineIntegration,
  defineStoreConfig,
  readSettings,
  type SettingValues,
  type StoreConfig,
  type StoreConfigInput,
  withSettings,
  z,
} from "@modulerjs/config";
import type { ReactNode } from "react";
import { type PaymentRenderers, StoreProvider } from "../client/store.js";
import type { LiveConfig } from "../data/live-config.js";
import { toPublicConfig } from "../data/public-config.js";
import type { Account, Cart, Product, ReviewPage } from "../data/types.js";
import { createMessages } from "@modulerjs/languages/interface";

/** An advertising tool that also receives the events on the server. */
export const ads = defineIntegration({
  family: "analytics",
  name: "ads",
  settings: z.strictObject({ account: z.string() }),
  purposes: () => ["MARKETING"],
  receivesEvents: true,
  origins: () => ({ script: ["https://ads.example.test"], frame: ["https://ads.example.test"] }),
  forBrowser: (settings) => settings,
});
/** An analytics tool that counts everyone, and records those who agree. */
export const stats = defineIntegration({
  family: "analytics",
  name: "stats",
  settings: z.strictObject({ site: z.string(), replays: z.boolean().default(false) }),
  purposes: ({ replays }) => (replays ? ["ANALYTICS"] : []),
  receivesEvents: true,
  origins: () => ({ connect: ["https://stats.example.test"] }),
  forBrowser: (settings) => settings,
});
/** A payment provider with its own component. */
export const wallet = defineIntegration({
  family: "payments",
  name: "wallet",
  settings: z.strictObject({ clientId: z.string() }),
  origins: () => ({ script: ["https://pay.example.test"], frame: ["https://pay.example.test"] }),
  forBrowser: (settings) => settings,
});
const integrations = [ads, stats, wallet] as const;

/** What differs from the sample store. */
export interface Overrides {
  file?: Partial<StoreConfigInput>;
  /** Variables of the environment; an empty one removes that of the sample store. */
  env?: Record<string, string>;
  /** Settings by their path. */
  settings?: SettingValues;
}

const FILE: StoreConfigInput = {
  id: "example",
  regions: [
    {
      id: "eu",
      name: "Europe",
      currency: "eur",
      countries: ["fr", "de"],
      vatRates: { fr: 20, de: 19 },
      defaultLocale: "en",
    },
    {
      id: "be",
      name: "Belgium",
      currency: "eur",
      countries: ["be"],
      vatRates: { be: 21 },
      defaultLocale: "fr-BE",
    },
  ],
  defaultRegion: "eu",
  locales: ["en", "fr", "fr-BE"],
  defaultLocale: "en",
};
const ENV = {
  STORE_DOMAIN: "localhost:3000",
  STORE_PAYMENTS_STRIPE_PUBLISHABLE_KEY: "pk_test_example",
};
const SETTINGS: SettingValues = {
  "identity.name": "Example",
  "identity.supportEmail": "help@example.test",
  "identity.legalEntity.name": "Example SAS",
  "identity.legalEntity.address": "1 Rue Haute, Lyon",
  "shipping.freeOver": { eur: 50 },
  "subscriptions.discountPercent": 10,
  "flags.affiliates": true,
  "flags.subscriptions": true,
  "flags.oneClickBuy": true,
};

/** @param overrides What differs. @returns What the code and the server say about a store. */
export function baseConfig({ file, env }: Overrides = {}): BaseConfig {
  return defineStoreConfig({ ...FILE, ...file }, integrations, { ...ENV, ...env });
}

/** @param overrides What differs. @returns The config of a store with every feature on. */
export function storeConfig(overrides: Overrides = {}): StoreConfig {
  const { settings } = readSettings({ ...SETTINGS, ...overrides.settings });
  return withSettings(baseConfig(overrides), settings);
}

/** @param overrides What differs. @returns The config as the server side of the storefront has it. */
export function liveConfig(overrides: Overrides = {}): Pick<LiveConfig, "base" | "read"> {
  return { base: baseConfig(overrides), read: async () => storeConfig(overrides) };
}

/** Wraps a component with the store it needs. */
export function Store(props: {
  children: ReactNode;
  locale?: string;
  overrides?: Overrides;
  paymentRenderers?: PaymentRenderers;
}) {
  const { children, locale = "en", overrides, paymentRenderers } = props;
  return (
    <StoreProvider
      config={toPublicConfig(storeConfig(overrides))}
      locale={locale}
      messages={createMessages(locale)}
      policyVersion="1"
      paymentRenderers={paymentRenderers}
    >
      {children}
    </StoreProvider>
  );
}

/** A picture that needs no network. */
export const IMAGE =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 8 8'%3E%3Cpath fill='%23ccc' d='M0 0h8v8H0z'/%3E%3C/svg%3E";

const price = { amount: 20, currency: "eur", compareAt: 25, lowestPrior: 19 };

export const product: Product = {
  id: "prod_1",
  handle: "wooden-lamp",
  title: "Wooden lamp",
  subtitle: "Warm light for small rooms",
  description: "A lamp made of oak.",
  image: IMAGE,
  images: [IMAGE, `${IMAGE}#2`],
  price,
  hasSeveralPrices: true,
  inStock: true,
  categories: [{ id: "cat_1", handle: "lamps", name: "Lamps" }],
  options: [{ title: "Size", values: ["Small", "Large"] }],
  variants: [
    {
      id: "variant_small",
      sku: "LAMP-S",
      title: "Small",
      options: { Size: "Small" },
      price,
      inStock: true,
      tiers: [{ from: 3, amount: 17 }],
      components: [],
    },
    {
      id: "variant_large",
      sku: "LAMP-L",
      title: "Large",
      options: { Size: "Large" },
      price: { ...price, amount: 30, compareAt: null, lowestPrior: null },
      inStock: false,
      tiers: [],
      components: [],
    },
  ],
  attributes: {},
  subscriptionIntervals: [30, 60],
  safety: {
    manufacturer_name: "Oak Works",
    manufacturer_address: "1 Forest Road, Lyon",
    responsible_person_name: null,
    responsible_person_address: null,
    identifier: "LAMP",
    warnings: "Keep dry",
  },
  claims: ["Made of European oak"],
  rating: { count: 12, average: 4.6 },
  seo: null,
};

export const reviews: ReviewPage = {
  count: 2,
  average: 4.5,
  reviews: [
    {
      id: "rev_1",
      rating: 5,
      title: "Lovely",
      body: "The light is soft.",
      display_name: "Ana",
      locale: "en",
      created_at: "2026-01-05T10:00:00.000Z",
      photos: [IMAGE],
    },
  ],
};

export const cart: Cart = {
  id: "cart_1",
  currency: "eur",
  countries: ["fr", "de"],
  email: null,
  address: null,
  items: [
    {
      id: "item_1",
      variant_id: "variant_small",
      product_id: "prod_1",
      product_handle: "wooden-lamp",
      title: "Wooden lamp",
      variant_title: "Small",
      image: IMAGE,
      quantity: 2,
      unit_price: 20,
      total: 40,
      interval_days: null,
    },
  ],
  code: null,
  item_total: 40,
  discount_total: 0,
  shipping_total: 0,
  tax_total: 6.67,
  total: 40,
  shipping_option_id: null,
  free_shipping_missing: 10,
};

export const account: Account = {
  email: "ana@example.test",
  first_name: "Ana",
  last_name: "Martin",
  orders: [
    {
      id: "order_1",
      number: 12,
      created_at: "2026-01-05T10:00:00.000Z",
      is_cancelled: false,
      total: 44.9,
      currency: "eur",
      items: [{ title: "Wooden lamp", quantity: 2, variant_id: "variant_small" }],
    },
  ],
  addresses: [
    {
      id: "addr_1",
      first_name: "Ana",
      last_name: "Martin",
      address_1: "2 Rue Haute",
      postal_code: "69001",
      city: "Lyon",
      country_code: "fr",
      is_default_shipping: true,
    },
  ],
  cards: [{ id: "pm_1", brand: "visa", last4: "4242", exp_month: 4, exp_year: 2030 }],
  subscriptions: [
    {
      id: "subs_1",
      status: "ACTIVE",
      title: "Wooden lamp",
      variant_id: "variant_small",
      quantity: 1,
      interval_days: 30,
      intervals_days: [30, 60],
      next_renewal_on: "2026-02-05",
      is_last_delivery: false,
      amount: 22.9,
      currency_code: "eur",
      shipping_address_id: "addr_1",
      card_id: "pm_1",
    },
  ],
};

export interface RecordedCall {
  route: string;
  query: URLSearchParams;
  body: Record<string, unknown>;
}

/**
 * Build a `fetch` that answers the store's routes.
 *
 * @param answers The answer of each `METHOD route`, or a function of the request. A number is
 * a refusal with this status.
 * @returns The function and the requests it received.
 */
export function fakeStoreApi(answers: Record<string, unknown | ((call: RecordedCall) => unknown)>) {
  const calls: RecordedCall[] = [];
  const fetch = async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(String(input), "http://localhost:3000");
    const route = `${init.method ?? "GET"} ${url.pathname.replace("/api/store/", "")}`;
    const call = {
      route,
      query: url.searchParams,
      body: init.body ? JSON.parse(init.body as string) : {},
    };
    calls.push(call);
    const known = route in answers ? answers[route] : route === "GET cart" ? NO_CART : undefined;
    const result = typeof known === "function" ? await known(call) : known;
    if (typeof result === "number")
      return Response.json({ message: "Refused" }, { status: result });
    return result === undefined ? new Response(null, { status: 204 }) : Response.json(result);
  };
  return { calls, fetch: fetch as typeof globalThis.fetch };
}

const NO_CART = { cart: null, signed_in: false };
