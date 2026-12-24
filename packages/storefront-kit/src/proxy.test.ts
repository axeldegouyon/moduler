// @vitest-environment node
import type { StoreConfigInput } from "@moduler/config";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { storeProxy } from "./proxy.js";
import type { SecurityPolicyOptions } from "./security-policy.js";
import { storeConfig } from "./testing/fixtures.js";

/** @returns The answer to a visitor who reads French. */
function visit(
  path: string,
  over: Partial<StoreConfigInput> = {},
  options?: SecurityPolicyOptions,
) {
  const request = new NextRequest(`http://localhost:3000${path}`, {
    headers: { "accept-language": "fr" },
  });
  return storeProxy(storeConfig(over), options)(request);
}

/** @returns The sources one directive allows. */
function allowed(directive: string, ...rest: [Partial<StoreConfigInput>?, SecurityPolicyOptions?]) {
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

  it("allows only the third parties the store uses", () => {
    const scripts = allowed("script-src");
    expect(scripts).toContain("https://js.stripe.com");
    expect(scripts.join(" ")).not.toMatch(/paypal|facebook|unsafe-eval/);
    expect(allowed("frame-ancestors")).toEqual(["'none'"]);
    expect(allowed("frame-src", { payments: {}, flags: {} })).toEqual(["'none'"]);
    const meta = { flags: { metaCapi: true }, analytics: { metaPixelId: "1" } };
    expect(allowed("script-src", meta)).toContain("https://connect.facebook.net");
  });

  it("allows the origins of the store's own payment provider and tracker", () => {
    const own = { payments: {}, flags: {} };
    const options = { paymentOrigins: ["https://js.pay.example"] };
    const analytics = { adapterKey: "own", origins: ["https://count.example"] };
    for (const directive of ["script-src", "connect-src", "img-src"]) {
      const sources = allowed(directive, { ...own, analytics }, options);
      expect(sources).toContain("https://js.pay.example");
      expect(sources).toContain("https://count.example");
    }
    expect(allowed("frame-src", own, options)).toEqual(["https://js.pay.example"]);
  });

  it("requires HTTPS everywhere but on the developer's machine", () => {
    const { identity } = storeConfig();
    const online = { identity: { ...identity, domain: "shop.example" } };
    expect(visit("/en", online).headers.get("strict-transport-security")).toContain("max-age");
    expect(visit("/en").headers.has("strict-transport-security")).toBe(false);
  });
});
