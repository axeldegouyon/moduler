import { describe, expect, it } from "vitest";
import { parseHandle } from "../affiliate/referral.js";
import { CONSENT_DAYS, parseChoice } from "../consent/choice.js";
import { formatDate, formatPrice } from "../i18n/format.js";
import { createMessages, translator } from "../i18n/index.js";
import { pickLocale } from "../proxy.js";
import { storeConfig } from "../testing/fixtures.js";
import { type RawCart, toCart } from "./cart.js";
import { CookieJar } from "./cookies.js";
import { regionOf, toPublicConfig } from "./public-config.js";
import { FORWARDED_ROUTES, matchRoute } from "./routes.js";

const RAW: RawCart = {
  id: "cart_1",
  currency_code: "eur",
  email: null,
  region_id: "reg_eu",
  customer_id: null,
  completed_at: null,
  metadata: null,
  item_total: 40.1,
  discount_total: 5,
  shipping_total: 4.9,
  tax_total: 7.5,
  total: 45,
  items: ["b", "a"].map((id, index) => ({
    id,
    variant_id: `variant_${id}`,
    product_id: "prod_1",
    product_handle: "lamp",
    product_title: "Lamp",
    variant_title: null,
    thumbnail: null,
    quantity: 1,
    unit_price: 20,
    total: 20,
    metadata: id === "a" ? { subscription_interval_days: 30 } : null,
    created_at: `2026-01-0${2 - index}T00:00:00.000Z`,
  })),
  region: { countries: [{ iso_2: "fr" }] },
  shipping_address: null,
  shipping_methods: [{ shipping_option_id: "so_1" }],
  promotions: [{ code: "AUTO", is_automatic: true }, { code: "TEN" }],
};

describe("toCart", () => {
  it("keeps the order of the items, the visitor's code and what free delivery needs", () => {
    const cart = toCart(RAW, { eur: 50 });
    expect(cart.items.map((item) => [item.id, item.interval_days])).toEqual([
      ["a", 30],
      ["b", null],
    ]);
    expect(cart).toMatchObject({
      code: "TEN",
      free_shipping_missing: 9.9,
      shipping_option_id: "so_1",
      countries: ["fr"],
    });
  });

  it("says nothing about free delivery without a threshold, and zero when it is reached", () => {
    expect(toCart(RAW, {}).free_shipping_missing).toBeNull();
    expect(toCart(RAW, { eur: 30 }).free_shipping_missing).toBe(0);
  });
});

describe("regionOf", () => {
  it.each([
    ["en", "eu"],
    ["fr", "eu"],
    ["fr-BE", "be"],
    ["fr-DE", "eu"],
    ["fr-US", "eu"],
  ])("finds the market of %s", (locale, region) => {
    expect(regionOf(storeConfig(), locale).id).toBe(region);
  });
});

describe("toPublicConfig", () => {
  it("never names a secret, even one of the environment", () => {
    const text = JSON.stringify(toPublicConfig(storeConfig()));
    expect(text).not.toMatch(/env|secret|webhook/i);
    expect(text).toContain("pk_test_example");
  });
});

describe("CookieJar", () => {
  it("hides its cookies from scripts and requires HTTPS outside development", () => {
    const jar = new CookieJar("moduler_cart=a%20b; broken=%E0%A4%A; =x", true);
    const headers = new Headers();
    expect(jar.get("cart")).toBe("a b");
    expect(jar.read("broken")).toBeUndefined();
    jar.set("customer", "token");
    jar.set("cart", null);
    jar.writeTo(headers);
    expect(jar.get("cart")).toBeUndefined();
    expect(headers.getSetCookie()).toEqual([
      "moduler_customer=token; Path=/; Max-Age=2592000; HttpOnly; SameSite=Lax; Secure",
      "moduler_cart=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax; Secure",
    ]);
  });
});

describe("matchRoute", () => {
  const find = (method: string, path: string) => matchRoute(FORWARDED_ROUTES, method, path);

  it("prefers a route without parameters", () => {
    expect(find("POST", "subscriptions/link")!.route.session).toBeUndefined();
    expect(find("POST", "subscriptions/subs_1")).toMatchObject({ params: { id: "subs_1" } });
  });

  it.each([
    ["GET", "carts/cart_1"],
    ["DELETE", "cards/.."],
    ["DELETE", "cards/%2e%2e"],
    ["POST", "one-click/a/b/pay"],
    ["GET", "consent"],
    ["GET", ""],
  ])("refuses %s %s", (method, path) => {
    expect(find(method, path)).toBeNull();
  });
});

describe("parseChoice", () => {
  const at = Date.UTC(2026, 0, 1);
  const choice = { subjectId: "s", analytics: true, marketing: "yes", policyVersion: "1", at };

  it("reads a choice, and only a clear yes is one", () => {
    expect(parseChoice(JSON.stringify(choice), at)).toMatchObject({
      analytics: true,
      marketing: false,
    });
  });

  it("asks again after six months, and when the cookie was tampered with", () => {
    const later = at + CONSENT_DAYS * 86_400_000;
    expect(parseChoice(JSON.stringify(choice), later)).toBeNull();
    expect(parseChoice("{", at)).toBeNull();
    expect(parseChoice("null", at)).toBeNull();
    expect(parseChoice(undefined)).toBeNull();
  });
});

describe("parseHandle", () => {
  it("accepts handles only", () => {
    expect(parseHandle("Anna-1")).toBe("anna-1");
    expect(parseHandle("a/b")).toBeNull();
    expect(parseHandle(undefined)).toBeNull();
  });
});

describe("texts", () => {
  it("has the same texts and placeholders in both languages", () => {
    const [en, fr] = [createMessages("en"), createMessages("fr-BE")];
    expect(Object.keys(fr).sort()).toEqual(Object.keys(en).sort());
    const names = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
    for (const key of Object.keys(en) as (keyof typeof en)[]) {
      expect([key, names(fr[key])]).toEqual([key, names(en[key])]);
    }
  });

  it("fills placeholders and lets a store replace a text", () => {
    const t = translator(createMessages("en", { "product.addToCart": "Get {what}" }));
    expect(t("product.addToCart", { what: "it" })).toBe("Get it");
    expect(t("product.addToCart")).toBe("Get {what}");
  });

  it("writes prices and days in the reader's way", () => {
    expect(formatPrice(12.5, "eur", "fr").replace(/\s/g, " ")).toBe("12,50 €");
    expect(formatDate("2026-01-05", "en", true)).toBe("January 5, 2026");
  });
});

describe("pickLocale", () => {
  it.each([
    [null, "en"],
    ["fr-BE,fr;q=0.9", "fr-BE"],
    ["fr-CA", "fr"],
    ["de, en;q=0.5", "en"],
    ["fr;q=0.1, en-GB;q=0.8", "en"],
    ["fr;q=0", "en"],
  ])("reads %s", (header, locale) => {
    expect(pickLocale(storeConfig(), header)).toBe(locale);
  });
});
