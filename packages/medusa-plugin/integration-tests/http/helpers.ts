import path from "node:path";
import type { MedusaContainer } from "@medusajs/framework/types";

export const APP = path.resolve(__dirname, "../app");

/** Secrets of the test application. */
export const TEST_ENV = {
  NODE_ENV: "test",
  JWT_SECRET: "test-jwt-secret",
  COOKIE_SECRET: "test-cookie-secret",
  MODULER_SIGNING_SECRET: "test-signing-secret",
  MODULER_ENCRYPTION_KEY: "test-encryption-key",
  STRIPE_API_KEY: "sk_test_sample",
  STRIPE_WEBHOOK_SECRET: "whsec_sample",
  STRIPE_CONNECT_WEBHOOK_SECRET: "whsec_connect_sample",
  PAYPAL_CLIENT_SECRET: "paypal-secret",
  PAYPAL_WEBHOOK_ID: "WH-1",
  PAYPAL_PAYOUTS_WEBHOOK_ID: "WH-2",
  ADMIN_URL: "http://localhost:9000",
  /** High, because every request of a test comes from one address. */
  TEST_RATE_LIMIT: "1000",
};

/** Everything loads from the built plugin, as in a store. */
const built = <T>(file: string): T =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require(`@modulerjs/medusa-plugin/${file}`) as T;

export const getRuntime = (container: MedusaContainer) =>
  built<typeof import("../../src/runtime")>("runtime").getRuntime(container);
const imports = () =>
  built<typeof import("../../src/services/store/import")>("services/store/import");

/** Prepare a store and fill it with a catalog. */
export async function seedStore(container: MedusaContainer, catalog: unknown) {
  const { publishableKey } = await setupStore(container);
  return { publishableKey, ...(await imports().importCatalog(container, catalog)) };
}

/** The settings of the sample store, which has every feature on. */
export const SETTINGS = {
  "identity.legalEntity.address": "1 Example Street, Paris",
  "shipping.price": { type: "markup", percent: 0, fixed: 1 },
  "shipping.freeOver": { eur: 100 },
  "shipping.packagingAllowanceG": 100,
  "affiliates.payouts.minimumAmount": 1,
  "subscriptions.discountPercent": 10,
  "lifecycle.couponTemplates.cartAbandoned": "COMEBACK",
  "retention.orders.automatic": true,
  "flags.affiliates": true,
  "flags.subscriptions": true,
  "flags.oneClickBuy": true,
};
export const setupStore = (container: MedusaContainer, answers: object = SETTINGS) =>
  built<typeof import("../../src/services/store/setup")>("services/store/setup").setupStore(
    container,
    answers as Record<string, unknown>,
  );
export const importCatalogFile: typeof import("../../src/services/store/import").importCatalogFile =
  (...args) => imports().importCatalogFile(...args);

export const operators = () =>
  built<typeof import("../../src/services/store/operator")>("services/store/operator");

/** The parts of the HTTP client the tests use. */
export interface Api {
  get(url: string, config?: object): Promise<{ status: number; data: any }>; // eslint-disable-line @typescript-eslint/no-explicit-any
  post(url: string, body?: unknown, config?: object): Promise<{ status: number; data: any }>; // eslint-disable-line @typescript-eslint/no-explicit-any
  delete(url: string, config?: object): Promise<{ status: number; data: any }>; // eslint-disable-line @typescript-eslint/no-explicit-any
}

export const ADDRESS = {
  first_name: "Sample",
  last_name: "Customer",
  address_1: "1 Secret Street",
  postal_code: "75001",
  city: "Paris",
  country_code: "fr",
  phone: "+33612345678",
};

/**
 * Create an admin user and sign them in.
 *
 * @param withSecondFactor Whether the session went through a second factor.
 * @param role What they may do; null for a user nobody gave a role to.
 */
export async function adminHeaders(
  container: MedusaContainer,
  withSecondFactor = true,
  role: "OWNER" | "MANAGER" | "SUPPORT" | null = "OWNER",
) {
  const { Modules } = await import("@medusajs/framework/utils");
  const { default: jwt } = await import("jsonwebtoken");
  const email = `operator-${Math.random().toString(36).slice(2)}@example.com`;
  const user = await container.resolve(Modules.USER).createUsers({ email });
  const identity = await container.resolve(Modules.AUTH).createAuthIdentities({
    provider_identities: [{ provider: "emailpass", entity_id: email }],
    app_metadata: { user_id: user.id },
  });
  const token = jwt.sign(
    {
      actor_id: user.id,
      actor_type: "user",
      auth_identity_id: identity.id,
      app_metadata: { user_id: user.id },
      mfa_enabled: withSecondFactor,
      ...(withSecondFactor && { mfa_challenge_completed_at: new Date().toISOString() }),
    },
    TEST_ENV.JWT_SECRET,
    { expiresIn: "1h" },
  );
  if (role) {
    const { accountStore } = await getRuntime(container);
    await accountStore.createOperatorAccounts({ email, user_id: user.id, role });
  }
  return {
    userId: user.id,
    email,
    config: { headers: { authorization: `Bearer ${token}` }, validateStatus: () => true },
  };
}

/** The parts of the test's Stripe (`app/fake-stripe.js`) that tests read and change. */
export interface FakeStripe {
  intents: Map<string, { id: string; status: string; amount: number; payment_method: string }>;
  cards: Map<string, { id: string; customer: string }>;
  /** What the bank does with a card: refuse it, or ask the customer to confirm. */
  behaviour: Map<string, string>;
}
export const fakeStripe = () => (globalThis as unknown as { fakeStripe: FakeStripe }).fakeStripe;

/** Sign a customer or an affiliate in through the link of their email. */
export async function signIn(
  shopper: Shopper,
  container: MedusaContainer,
  email: string,
  actor: "customer" | "affiliate" = "customer",
): Promise<Shopper> {
  const token = (await getRuntime(container)).links.sign(`${actor}-sign-in`, email, 0.01);
  const path = actor === "customer" ? "sign-in" : "affiliate-portal/sign-in";
  const { data } = await shopper.post(`/store/moduler/${path}/confirm`, { token });
  return shopper.as(data.token);
}

/** Buys items through the public store API, as the storefront does. */
export class Shopper {
  readonly headers: { headers: Record<string, string>; validateStatus: () => boolean };

  constructor(
    private readonly api: Api,
    private readonly publishableKey: string,
    token?: string,
  ) {
    this.headers = {
      headers: {
        "x-publishable-api-key": publishableKey,
        ...(token && { authorization: `Bearer ${token}` }),
      },
      validateStatus: () => true,
    };
  }

  /** The same shopper, signed in. */
  as = (token: string) => new Shopper(this.api, this.publishableKey, token);

  get = (url: string) => this.api.get(url, this.headers);
  post = (url: string, body: unknown = {}) => this.api.post(url, body, this.headers);
  delete = (url: string) => this.api.delete(url, this.headers);

  async variantId(sku: string): Promise<string> {
    const { data } = await this.get("/store/products?fields=*variants&limit=100");
    return data.products
      .flatMap((product: { variants: { id: string; sku: string }[] }) => product.variants)
      .find((variant: { sku: string }) => variant.sku === sku).id;
  }

  async cart(
    items: { sku: string; quantity: number }[],
    options: { country?: string; email?: string; locale?: string; metadata?: object } = {},
  ) {
    const { country = "fr", email = "shopper@example.com", locale, metadata } = options;
    const { data } = await this.get("/store/regions");
    const region = data.regions.find((entry: { countries: { iso_2: string }[] }) =>
      entry.countries.some(({ iso_2 }) => iso_2 === country),
    );
    const created = await this.post("/store/carts", {
      region_id: region.id,
      email,
      locale,
      metadata,
      shipping_address: { ...ADDRESS, country_code: country },
      items: await Promise.all(
        items.map(async ({ sku, quantity }) => ({
          variant_id: await this.variantId(sku),
          quantity,
        })),
      ),
    });
    return created.data.cart;
  }

  async ship(cartId: string, method = "STANDARD") {
    const { data } = await this.get(`/store/shipping-options?cart_id=${cartId}`);
    const option = data.shipping_options.find(
      (entry: { data: { method_code: string } }) => entry.data.method_code === method,
    );
    return this.post(`/store/carts/${cartId}/shipping-methods`, { option_id: option.id });
  }

  async pay(cartId: string) {
    const collection = await this.post("/store/payment-collections", { cart_id: cartId });
    await this.post(
      `/store/payment-collections/${collection.data.payment_collection.id}/payment-sessions`,
      { provider_id: "pp_system_default" },
    );
    return this.post(`/store/carts/${cartId}/complete`);
  }

  async buy(items: { sku: string; quantity: number }[], options?: Parameters<Shopper["cart"]>[1]) {
    const cart = await this.cart(items, options);
    await this.ship(cart.id);
    const { data } = await this.pay(cart.id);
    return data.order as { id: string; display_id: number; total: number };
  }
}

/** Wait until something is true, for work that runs after a response. */
export async function eventually<T>(read: () => Promise<T | undefined | false>): Promise<T> {
  for (let attempt = 0; attempt < 50; attempt++) {
    const value = await read();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("The expected change did not happen within five seconds");
}
