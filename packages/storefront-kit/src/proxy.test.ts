// @vitest-environment node
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { storeProxy } from "./proxy.js";
import type { SecurityPolicyOptions } from "./security-policy.js";
import { type Overrides, baseConfig } from "./testing/fixtures.js";

/** @returns The answer to a visitor who reads French. */
function visit(path: string, over: Overrides = {}, options?: SecurityPolicyOptions, cookie = "") {
  const request = new NextRequest(`http://localhost:3000${path}`, {
    headers: { "accept-language": "fr", cookie },
  });
  return storeProxy(baseConfig(over), options)(request);
}

const NO_STRIPE = { STORE_PAYMENTS_STRIPE_PUBLISHABLE_KEY: "" };

/** @returns The sources one directive allows. */
function allowed(directive: string, ...rest: [Overrides?, SecurityPolicyOptions?]) {
  const policy = visit("/en", ...rest).headers.get("content-security-policy")!;
  const rule = policy.split("; ").find((entry) => entry.startsWith(`${directive} `))!;
  return rule.split(" ").slice(1);
}

describe("storeProxy", () => {
  it("adds the language an address lacks", () => {
    expect(visit("/r/anna?x=1").headers.get("location")).toBe(
      "http://localhost:3000/fr/r/anna?x=1",
    );
    expect(visit("/en/r/anna").headers.get("location")).toBeNull();
  });

  it("prefers the language the visitor chose, when the store still has it", () => {
    const home = (cookie: string) =>
      visit("/", {}, undefined, cookie).headers.get("location")!.split("/").at(-1);
    expect(home("moduler_locale=en")).toBe("en");
    expect(home("moduler_locale=xx")).toBe("fr");
  });

  it("allows only the third parties the store uses", () => {
    const scripts = allowed("script-src");
    expect(scripts).toContain("https://js.stripe.com");
    expect(scripts.join(" ")).not.toMatch(/ads\.example|unsafe-eval/);
    expect(allowed("frame-ancestors")).toEqual(["'none'"]);
    expect(allowed("frame-src", { env: NO_STRIPE })).toEqual(["'none'"]);
    const env = { STORE_ANALYTICS_ADAPTER_KEYS: "ads", STORE_ANALYTICS_ADS_ACCOUNT: "1" };
    expect(allowed("script-src", { env })).toContain("https://ads.example.test");
    expect(allowed("connect-src", { env })).not.toContain("https://ads.example.test");
  });

  it("gives each integration the origins it declares, and those of nobody else", () => {
    const over = {
      env: {
        ...NO_STRIPE,
        STORE_PAYMENTS_WALLET_CLIENT_ID: "1",
        STORE_ANALYTICS_ADAPTER_KEYS: "stats",
        STORE_ANALYTICS_STATS_SITE: "1",
        STORE_ANALYTICS_ADS_ACCOUNT: "1",
      },
    };
    expect(allowed("frame-src", over)).toEqual(["https://pay.example.test"]);
    expect(allowed("connect-src", over)).toEqual(["'self'", "https://stats.example.test"]);
  });

  it("requires HTTPS everywhere but on the developer's machine", () => {
    const online = { env: { STORE_DOMAIN: "shop.example" } };
    expect(visit("/en", online).headers.get("strict-transport-security")).toContain("max-age");
    expect(visit("/en").headers.has("strict-transport-security")).toBe(false);
  });
});
