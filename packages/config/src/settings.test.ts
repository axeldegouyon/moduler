import { describe, expect, it } from "vitest";
import {
  changeSettings,
  consentPurposes,
  defaultSettings,
  publicSettings,
  readSettings,
  SETTINGS,
  SettingsError,
  type SettingValues,
  settingValues,
  withSettings,
} from "./settings.js";
import { defineStoreConfig } from "./store-config.js";

const base = (env: Record<string, string> = {}) =>
  defineStoreConfig(
    {
      id: "sample",
      defaultRegion: "eu",
      defaultLocale: "en",
      locales: ["en"],
      regions: [
        {
          id: "eu",
          name: "Europe",
          currency: "eur",
          countries: ["fr"],
          defaultLocale: "en",
          vatRates: { fr: 20 },
        },
      ],
    },
    [],
    env,
  );
const STRIPE = { STORE_PAYMENTS_STRIPE_PUBLISHABLE_KEY: "pk_test_sample" };

/** Return the problems reported for a change, or an empty list when it is accepted. */
const problemsOf = (changes: SettingValues, env = {}): readonly string[] => {
  try {
    changeSettings(base(env), defaultSettings(), changes);
    return [];
  } catch (error) {
    if (error instanceof SettingsError) return error.problems;
    throw error;
  }
};

describe("the list of settings", () => {
  it("gives a type and a default to every one", () => {
    expect(SETTINGS.filter(({ type }) => type === undefined)).toEqual([]);
    expect(new Set(SETTINGS.map(({ key }) => key)).size).toBe(SETTINGS.length);
    const find = (key: string) => SETTINGS.find((setting) => setting.key === key);
    expect(find("returns.windowDays")).toEqual({
      key: "returns.windowDays",
      type: "number",
      isOptional: false,
      default: 14,
    });
    expect(find("payments.payLaterMinimum")).toMatchObject({ isOptional: true, default: null });
    expect(find("promotions.secondCode")?.options).toEqual(["replace", "refuse"]);
    expect(find("consent.purposes")).toMatchObject({
      type: "choices",
      options: ["ANALYTICS", "MARKETING"],
    });
    expect(find("shipping.freeOver")?.type).toBe("amounts");
    expect(find("shipping.price")?.type).toBe("shippingPrice");
    expect(find("lifecycle.abandonedCartHours")?.type).toBe("numbers");
  });

  it("writes every value of a new store, and reads the same settings back", () => {
    const values = settingValues(defaultSettings());
    expect(Object.keys(values)).toEqual(SETTINGS.map(({ key }) => key));
    expect(readSettings(values)).toEqual({ settings: defaultSettings(), refused: [] });
  });
});

describe("readSettings", () => {
  it("opens a store whose values are missing, unknown or no longer accepted", () => {
    const { settings, refused } = readSettings({
      "identity.name": "Other Store",
      "returns.windowDays": 7,
      "removed.setting": true,
    });
    expect(settings.identity.name).toBe("Other Store");
    expect(settings.returns.windowDays).toBe(14);
    expect(settings.flags.reviews).toBe(true);
    expect(refused).toEqual(["returns.windowDays"]);
  });
});

describe("changeSettings", () => {
  it("changes what it is given and keeps the rest", () => {
    const first = changeSettings(base(), defaultSettings(), {
      "identity.name": " Other Store ",
      "shipping.freeOver": { eur: 60 },
      "payments.payLaterMinimum": 50,
    });
    const second = changeSettings(base(), first, {
      "returns.windowDays": 30,
      "payments.payLaterMinimum": null,
      "shipping.freeOver": null,
    });
    expect(second.identity.name).toBe("Other Store");
    expect(second.returns.windowDays).toBe(30);
    expect(second.payments.payLaterMinimum).toBeUndefined();
    expect(second.shipping.freeOver).toEqual({});
    expect(first.returns.windowDays).toBe(14);
  });

  it.each<[string, SettingValues]>([
    ["returns.windowDays", { "returns.windowDays": 7 }],
    ["identity.supportEmail", { "identity.supportEmail": "nobody" }],
    ["shipping.price", { "shipping.price": { type: "flat" } }],
    ["shipping.freeOver", { "shipping.freeOver": { usd: 60 } }],
    ["lifecycle.abandonedCartHours", { "lifecycle.abandonedCartHours": [24, 1, 72] }],
    ["retention.eventDays", { "retention.eventDays": 10 }],
    ["retention.abandonedCartDays", { "retention.abandonedCartDays": 7 }],
    ["security.requestsPerMinute", { "security.requestsPerMinute": 1 }],
    ["__proto__.name", { "__proto__.name": "x" }],
  ])("names the setting it refuses: %s", (key, changes) => {
    expect(problemsOf(changes)).toHaveLength(1);
    expect(problemsOf(changes)[0]).toContain(key);
  });

  it("asks for Stripe before a feature that charges a card later", () => {
    expect(problemsOf({ "flags.subscriptions": true })).toEqual([
      "flags.subscriptions: needs Stripe",
    ]);
    expect(problemsOf({ "flags.oneClickBuy": true }, STRIPE)).toEqual([]);
  });

  it("does not block the other changes once Stripe is removed", () => {
    const on = changeSettings(base(STRIPE), defaultSettings(), { "flags.subscriptions": true });
    expect(changeSettings(base(), on, { "returns.windowDays": 30 }).returns.windowDays).toBe(30);
  });
});

describe("withSettings", () => {
  const settings = changeSettings(base(STRIPE), defaultSettings(), {
    "flags.subscriptions": true,
    "payments.payLaterMinimum": 50,
  });

  it("completes the identity and the payments of the store", () => {
    const config = withSettings(base(STRIPE), settings);
    expect(config.identity).toMatchObject({ id: "sample", domain: "localhost:3000" });
    expect(config.identity.name).toBe("Sample Store");
    expect(config.payments).toMatchObject({ providers: ["system"], payLaterMinimum: 50 });
    expect(config.flags.subscriptions).toBe(true);
  });

  it("keeps a feature off while Stripe is missing", () => {
    expect(withSettings(base(), settings).flags.subscriptions).toBe(false);
  });

  it("never shows the costs of the store to the storefront", () => {
    const visible = publicSettings(
      changeSettings(base(), defaultSettings(), {
        "lifecycle.couponTemplates.cartAbandoned": "COMEBACK",
      }),
    );
    expect(Object.keys(visible)).not.toContain("economics");
    expect(visible.shipping).toEqual({ freeOver: {} });
    expect(JSON.stringify(visible)).not.toContain("COMEBACK");
  });

  it("asks visitors for what the features need", () => {
    const asked = (changes: SettingValues) =>
      consentPurposes(withSettings(base(), changeSettings(base(), defaultSettings(), changes)));
    expect(asked({})).toEqual([]);
    expect(asked({ "flags.affiliates": true })).toEqual(["MARKETING"]);
    expect(asked({ "consent.purposes": ["MARKETING"] })).toEqual(["MARKETING"]);
  });
});
