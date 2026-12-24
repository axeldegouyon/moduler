import { describe, expect, it } from "vitest";
import {
  assertSecrets,
  defineStoreConfig,
  requiredSecrets,
  StoreConfigError,
  type StoreConfigInput,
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
