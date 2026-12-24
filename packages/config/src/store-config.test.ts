import { describe, expect, it } from "vitest";
import {
  assertSecrets,
  defineStoreConfig,
  requiredSecrets,
  StoreConfigError,
  type StoreConfigInput,
  storeVariables,
} from "./store-config.js";

const minimal = (): StoreConfigInput => ({
  identity: {
    id: "sample",
    name: "Sample Store",
    domain: "store.example.com",
    supportEmail: "support@example.com",
    legalEntity: { name: "Sample SAS", address: "1 Sample Street, Paris", country: "fr" },
  },
  defaultRegion: "fr",
  defaultLocale: "fr",
  locales: ["fr", "en"],
  regions: [
    {
      id: "fr",
      name: "France",
      currency: "eur",
      countries: ["fr"],
      defaultLocale: "fr",
      vatRates: { fr: 20 },
      paymentProviders: ["stripe"],
    },
  ],
  payments: { stripe: { publishableKey: "pk_test_sample" } },
  supplier: { adapterKey: "sandbox", name: "Sandbox", shipFromCountry: "fr" },
  shipping: { price: { type: "pass_through" } },
});

/** Return the problems reported for a config, or an empty list when it is valid. */
const problemsOf = (change: (config: any) => void): readonly string[] => {
  const config = minimal();
  change(config);
  try {
    defineStoreConfig(config);
    return [];
  } catch (error) {
    if (error instanceof StoreConfigError) return error.problems;
    throw error;
  }
};

describe("defineStoreConfig", () => {
  it("applies the documented defaults", () => {
    const config = defineStoreConfig(minimal());
    expect(config.returns.windowDays).toBe(14);
    expect(config.lifecycle.abandonedCartHours).toEqual([1, 24, 72]);
    expect(config.affiliates.attributionWindowDays).toBe(30);
    expect(config.economics.breakEvenRoasAlert).toBe(2.5);
    expect(config.shipping.rateChangeAlertPercent).toBe(10);
    expect(config.flags.metaCapi).toBe(false);
  });

  it.each<[string, (config: any) => void]>([
    ["identity.name", (config) => delete config.identity.name],
    ["defaultRegion", (config) => delete config.defaultRegion],
    ["supplier.adapterKey", (config) => delete config.supplier.adapterKey],
    ["payments.stripe", (config) => delete config.payments.stripe],
    ["payments.stripe.publishableKey", (config) => delete config.payments.stripe.publishableKey],
    ["regions.0.vatRates.fr", (config) => (config.regions[0].vatRates = {})],
  ])("names the missing key %s", (key, change) => {
    expect(problemsOf(change).some((problem) => problem.startsWith(`${key}:`))).toBe(true);
  });

  it("refuses a secret key where the publishable key belongs", () => {
    const problems = problemsOf((c) => (c.payments.stripe.publishableKey = "sk_test_sample"));
    expect(problems[0]).toContain("publishableKey");
    expect(problems.join()).not.toContain("sk_test_sample");
  });

  it("refuses a secret value where a variable name belongs", () => {
    expect(problemsOf((c) => (c.supplier.credentialsEnv = ["abc-123"]))).toHaveLength(1);
  });

  it("refuses unknown keys, a region that does not exist and a country listed twice", () => {
    expect(problemsOf((c) => (c.unknown = true))).toHaveLength(1);
    expect(problemsOf((c) => (c.defaultRegion = "be"))).toHaveLength(1);
    expect(problemsOf((c) => c.regions.push({ ...c.regions[0], id: "copy" }))).toHaveLength(1);
  });

  it("refuses a return window below the legal minimum", () => {
    expect(problemsOf((c) => (c.returns = { windowDays: 7 }))[0]).toContain("returns.windowDays");
  });
});

describe("environment variables", () => {
  const define = (env: Record<string, string>, change: (config: any) => void = () => {}) => {
    const config = minimal();
    change(config);
    return defineStoreConfig(config, env);
  };

  it("win over the config, whatever the type of the value", () => {
    const config = define({
      STORE_IDENTITY_NAME: " Other Store ",
      STORE_RETURNS_WINDOW_DAYS: "30",
      STORE_FLAGS_REVIEWS: "false",
      STORE_LOCALES: "fr, en, de",
      STORE_LIFECYCLE_ABANDONED_CART_HOURS: "2,30,80",
      STORE_SHIPPING_PRICE: '{"type":"flat","amount":4.9}',
      STORE_SHIPPING_FREE_OVER: '{"eur":70}',
      STORE_ANALYTICS_SINKS: "none",
    });
    expect(config.identity.name).toBe("Other Store");
    expect(config.returns.windowDays).toBe(30);
    expect(config.flags.reviews).toBe(false);
    expect(config.locales).toEqual(["fr", "en", "de"]);
    expect(config.lifecycle.abandonedCartHours).toEqual([2, 30, 80]);
    expect(config.shipping.price).toEqual({ type: "flat", amount: 4.9 });
    expect(config.shipping.freeOver).toEqual({ eur: 70 });
    expect(config.analytics.sinks).toEqual([]);
  });

  it("create an optional section, and leave the written config as it is", () => {
    const input = minimal();
    delete (input as { payments: { stripe?: object } }).payments.stripe;
    const { payments } = defineStoreConfig(input, {
      STORE_PAYMENTS_STRIPE_PUBLISHABLE_KEY: "pk_live_sample",
    });
    expect(payments.stripe).toMatchObject({
      publishableKey: "pk_live_sample",
      secretKeyEnv: "STRIPE_API_KEY",
    });
    expect(input.payments).toEqual({});
  });

  it("count as missing when they are empty", () => {
    expect(define({ STORE_IDENTITY_NAME: "", STORE_SECURITY_REQUESTS_PER_MINUTE: " " })).toEqual(
      define({}),
    );
  });

  it.each([
    ["STORE_RETURNS_WINDOW_DAYS", "soon", "returns.windowDays"],
    ["STORE_FLAGS_REVIEWS", "yes", "flags.reviews"],
    ["STORE_SHIPPING_FREE_OVER", "{eur", "shipping.freeOver"],
    ["STORE_SHIPPING_PRICE", '{"type":"flat"}', "shipping.price"],
  ])("are named when their value is refused: %s", (name, value, path) => {
    const problem = new RegExp(`${path.replace(".", "\\.")}.*\\(from ${name}\\)`);
    expect(() => define({ [name]: value })).toThrow(problem);
  });

  it("are listed once each, without the names of secrets", () => {
    const names = storeVariables().map((variable) => variable.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toEqual(
      expect.arrayContaining(["STORE_REGIONS", "STORE_RETENTION_ORDERS_AUTOMATIC"]),
    );
    expect(names.filter((name) => name.endsWith("_ENV"))).toEqual([]);
  });
});

describe("integrations", () => {
  it("need the section of the adapter they name", () => {
    expect(problemsOf((c) => (c.email = { adapterKey: "smtp" }))[0]).toContain("email.smtp");
    expect(problemsOf((c) => (c.marketing = { adapterKey: "dittofeed" }))[0]).toContain(
      "dittofeed",
    );
    expect(problemsOf((c) => (c.analytics = { adapterKey: "umami" }))[0]).toContain("umami");
  });

  it("need their secrets, only when they are used", () => {
    const smtp = { host: "smtp.example.com", user: "store" };
    const using = (email: object) => requiredSecrets(defineStoreConfig({ ...minimal(), email }));
    expect(using({ adapterKey: "smtp", smtp })).toContain("SMTP_PASSWORD");
    expect(using({ adapterKey: "none", smtp })).not.toContain("SMTP_PASSWORD");
    expect(using({ adapterKey: "own", credentialsEnv: ["OWN_KEY"] })).toContain("OWN_KEY");
  });
});

describe("retention and payment methods", () => {
  it("refuses events that would be deleted before the delays that read them", () => {
    expect(problemsOf((c) => (c.retention = { eventDays: 10 }))[0]).toContain(
      "retention.eventDays",
    );
    expect(problemsOf((c) => (c.retention = { abandonedCartDays: 7 }))[0]).toContain(
      "retention.abandonedCartDays",
    );
  });

  it("keeps orders unless the store decides otherwise", () => {
    expect(defineStoreConfig(minimal()).retention.orders).toEqual({ automatic: false, years: 10 });
  });

  it("gives every region the store's methods, unless it has its own", () => {
    const input = minimal();
    delete input.regions[0]!.paymentProviders;
    input.payments.providers = ["stripe", "system"];
    expect(defineStoreConfig(input).regions[0]!.paymentProviders).toEqual(["stripe", "system"]);
    delete input.payments.providers;
    expect(() => defineStoreConfig(input)).toThrow(/payments\.providers: is required/);
  });
});

describe("assertSecrets", () => {
  it("names each missing variable", () => {
    const config = defineStoreConfig(minimal());
    expect(() => assertSecrets(config, { DATABASE_URL: "postgres://db" })).toThrow(
      /STRIPE_API_KEY: environment variable is not set/,
    );
  });

  it("passes when every variable is set", () => {
    const config = defineStoreConfig(minimal());
    const env = Object.fromEntries(requiredSecrets(config).map((name) => [name, "value"]));
    expect(() => assertSecrets(config, env)).not.toThrow();
  });
});
