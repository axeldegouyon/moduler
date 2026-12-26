import { describe, expect, it } from "vitest";
import { z } from "zod";
import { defineIntegration, settingsOf } from "./definitions.js";
import { consentPurposes, defaultSettings, withSettings } from "./settings.js";
import {
  assertSecrets,
  defineStoreConfig,
  paymentProviderId,
  requiredSecrets,
  StoreConfigError,
  type StoreConfigInput,
  storeUrl,
  storeVariables,
} from "./store-config.js";

type Env = Record<string, string>;

const minimal = (): StoreConfigInput => ({
  id: "sample",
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
    },
  ],
});
const STRIPE = { STORE_PAYMENTS_STRIPE_PUBLISHABLE_KEY: "pk_test_sample" };

/** Return the problems reported for a store, or an empty list when it is valid. */
const problemsOf = (
  change: (config: any) => void,
  env: Env = {},
  integrations: Parameters<typeof defineStoreConfig>[1] = [],
): readonly string[] => {
  const config = minimal();
  change(config);
  try {
    defineStoreConfig(config, integrations, env);
    return [];
  } catch (error) {
    if (error instanceof StoreConfigError) return error.problems;
    throw error;
  }
};
const unchanged = () => {};

describe("the config file", () => {
  it("applies the documented defaults", () => {
    const config = defineStoreConfig(minimal(), [], {});
    expect(config.identity).toEqual({ id: "sample", domain: "localhost:3000" });
    expect(config.security.adminPasswordLength).toBe(12);
    expect(config.cache).toEqual({ catalog: false, catalogSeconds: 300 });
    expect(config.integrations).toEqual([]);
  });

  it.each<[string, (config: any) => void]>([
    ["id", (config) => delete config.id],
    ["defaultRegion", (config) => (config.defaultRegion = "be")],
    ["defaultLocale", (config) => (config.defaultLocale = "de")],
    ["regions.0.vatRates.fr", (config) => (config.regions[0].vatRates = {})],
    ["regions.1.countries", (config) => config.regions.push({ ...config.regions[0], id: "copy" })],
    ["regions.0.defaultLocale", (config) => (config.regions[0].defaultLocale = "de")],
    ["config", (config) => (config.identity = { name: "A setting of the admin" })],
  ])("names the key to correct: %s", (key, change) => {
    const problems = problemsOf(change);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(new RegExp(`^${key.replaceAll(".", "\\.")}:`));
  });
});

describe("the services in the environment", () => {
  it("have a value for each type of variable", () => {
    const config = defineStoreConfig(minimal(), [], {
      ...STRIPE,
      STORE_DOMAIN: " store.example.com ",
      STORE_PAYMENTS_PROVIDERS: "stripe, system",
      STORE_PAYMENTS_PAYOUT_PROVIDERS: "none",
      STORE_EMAIL_FROM_ADDRESS: "store@example.com",
    });
    expect(storeUrl(config)).toBe("https://store.example.com");
    expect(config.payments).toMatchObject({
      providers: ["stripe", "system"],
      payoutProviders: [],
      stripe: { publishableKey: "pk_test_sample" },
    });
    expect(config.email.fromAddress).toBe("store@example.com");
  });

  it("count as missing when they are empty", () => {
    expect(
      defineStoreConfig(minimal(), [], { STORE_DOMAIN: "", STORE_EMAIL_ADAPTER_KEY: " " }),
    ).toEqual(defineStoreConfig(minimal(), [], {}));
  });

  it("say nothing about what the file or the admin decides", () => {
    const env = { STORE_LOCALES: "de", STORE_IDENTITY_NAME: "Other Store" };
    expect(defineStoreConfig(minimal(), [], env)).toEqual(defineStoreConfig(minimal(), [], {}));
    const names = storeVariables().map((variable) => variable.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toContain("STORE_PAYMENTS_REGION_PROVIDERS");
    expect(names).not.toContain("STORE_LOCALES");
  });

  it.each<[string, Env]>([
    ["STORE_DOMAIN", { STORE_DOMAIN: "https://store.example.com" }],
    ["STORE_PAYMENTS_REGION_PROVIDERS", { STORE_PAYMENTS_REGION_PROVIDERS: "{fr" }],
    ["STORE_PAYMENTS_REGION_PROVIDERS", { STORE_PAYMENTS_REGION_PROVIDERS: '{"be":["system"]}' }],
    ["STORE_PAYMENTS_PAYOUT_PROVIDERS", { STORE_PAYMENTS_PAYOUT_PROVIDERS: "PIGEON" }],
    ["STORE_PAYMENTS_STRIPE_PUBLISHABLE_KEY", { STORE_PAYMENTS_PROVIDERS: "stripe" }],
    ["STORE_PAYMENTS_STRIPE_PUBLISHABLE_KEY", { STORE_PAYMENTS_PAYOUT_PROVIDERS: "STRIPE" }],
  ])("are named when their value is refused: %s", (name, env) => {
    const problems = problemsOf(unchanged, env);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(new RegExp(`^${name}:`));
  });

  it("never quote a secret key written in the place of the publishable one", () => {
    const problems = problemsOf(unchanged, {
      STORE_PAYMENTS_STRIPE_PUBLISHABLE_KEY: "sk_test_sample",
    });
    expect(problems[0]).toContain("publishable key");
    expect(problems.join()).not.toContain("sk_test_sample");
  });

  it("pay every region the same way, unless one has its own list", () => {
    const [france] = minimal().regions;
    const input = minimal();
    input.regions.push({ ...france!, id: "be", countries: ["be"], vatRates: { be: 21 } });
    const { regions } = defineStoreConfig(input, [], {
      ...STRIPE,
      STORE_PAYMENTS_PROVIDERS: "stripe",
      STORE_PAYMENTS_REGION_PROVIDERS: '{"be":["system"]}',
    });
    expect(regions.map(({ paymentProviders }) => paymentProviders)).toEqual([
      ["stripe"],
      ["system"],
    ]);
  });
});

describe("integrations", () => {
  const mail = defineIntegration({
    family: "email",
    name: "mail",
    settings: z.strictObject({ host: z.string(), user: z.string().optional() }),
    secrets: ({ user }) => (user ? ["MAIL_PASSWORD"] : []),
  });
  const counter = defineIntegration({
    family: "analytics",
    name: "visitCounter",
    settings: z.strictObject({ site: z.string().default("main"), replays: z.boolean().optional() }),
    purposes: ({ replays }) => (replays ? ["ANALYTICS"] : []),
    origins: ({ site }) => ({ script: [`https://${site}.example.com`] }),
    forBrowser: ({ site }) => ({ site }),
  });
  const wallet = defineIntegration({
    family: "payments",
    name: "wallet",
    settings: z.strictObject({ clientId: z.string() }),
  });
  const all = [mail, counter, wallet];
  const define = (env: Env) => defineStoreConfig(minimal(), all, env);
  const MAIL = { STORE_EMAIL_MAIL_HOST: "smtp.example.com", STORE_EMAIL_MAIL_USER: "store" };

  it("become plain data once the environment names them", () => {
    const config = define({
      ...MAIL,
      STORE_EMAIL_ADAPTER_KEY: "mail",
      STORE_ANALYTICS_ADAPTER_KEYS: "visitCounter",
      STORE_ANALYTICS_VISIT_COUNTER_SITE: "eu",
    });
    expect(structuredClone(config.integrations)).toEqual(config.integrations);
    expect(settingsOf(config, mail).host).toBe("smtp.example.com");
    expect(config.integrations[1]).toMatchObject({
      name: "visitCounter",
      origins: { script: ["https://eu.example.com"] },
      browserSettings: { site: "eu" },
    });
    expect(requiredSecrets(config)).toContain("MAIL_PASSWORD");
  });

  it("need no secret and get no setting while they are not used", () => {
    const config = define(MAIL);
    expect(requiredSecrets(config)).not.toContain("MAIL_PASSWORD");
    expect(() => settingsOf(config, mail)).toThrow("does not use email.mail");
  });

  it.each<[string, Env]>([
    [
      'STORE_EMAIL_ADAPTER_KEY: no integration "mial" is listed; found mail',
      { STORE_EMAIL_ADAPTER_KEY: "mial" },
    ],
    ["STORE_EMAIL_MAIL_HOST: ", { STORE_EMAIL_ADAPTER_KEY: "mail" }],
    ["STORE_ANALYTICS_ADAPTER_KEYS: ", { STORE_ANALYTICS_ADAPTER_KEYS: "toString" }],
    ["STORE_PAYMENTS_WALLET_CLIENT_ID: ", { STORE_PAYMENTS_PROVIDERS: "wallet" }],
  ])("are refused with the variable to correct: %s", (problem, env) => {
    expect(problemsOf(unchanged, env, all)[0]).toContain(problem);
  });

  it("pay in the regions under the id of their provider", () => {
    expect(define({ STORE_PAYMENTS_WALLET_CLIENT_ID: "1" }).integrations).toHaveLength(1);
    expect(["wallet", "stripe", "system", "pp_own_id"].map(paymentProviderId)).toEqual([
      "pp_wallet_wallet",
      "pp_stripe_stripe",
      "pp_system_default",
      "pp_own_id",
    ]);
  });

  it("decide what visitors are asked", () => {
    const asked = (env: Env) =>
      consentPurposes(
        withSettings(
          define({ STORE_ANALYTICS_ADAPTER_KEYS: "visitCounter", ...env }),
          defaultSettings(),
        ),
      );
    expect(asked({})).toEqual([]);
    expect(asked({ STORE_ANALYTICS_VISIT_COUNTER_REPLAYS: "true" })).toEqual(["ANALYTICS"]);
  });

  it("cannot take a name that would break the variables or the deliveries", () => {
    const named = (name: string) => () =>
      defineIntegration({ family: "analytics", name, settings: z.strictObject({}) });
    expect(named("google-tag")).toThrow("camel case");
    expect(named("webhook")).toThrow("name of Moduler");
  });
});

describe("assertSecrets", () => {
  const config = defineStoreConfig(minimal(), [], STRIPE);

  it("names each missing variable", () => {
    expect(() => assertSecrets(config, { DATABASE_URL: "postgres://db" })).toThrow(
      /STRIPE_API_KEY: environment variable is not set/,
    );
  });

  it("passes when every variable is set", () => {
    const env = Object.fromEntries(requiredSecrets(config).map((name) => [name, "value"]));
    expect(() => assertSecrets(config, env)).not.toThrow();
  });
});
