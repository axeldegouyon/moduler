import { describe, expect, it } from "vitest";
import { securityHeaders } from "./next-config.js";
import { storeConfig } from "./testing/fixtures.js";

/** @returns The sources one directive allows. */
function allowed(directive: string, options?: Parameters<typeof securityHeaders>[1]): string[] {
  const config = { ...storeConfig(), payments: {} };
  const { value } = securityHeaders(config, options)[0]!.headers.find(
    ({ key }) => key === "Content-Security-Policy",
  )!;
  const rule = value.split("; ").find((entry) => entry.startsWith(`${directive} `))!;
  return rule.split(" ").slice(1);
}

describe("securityHeaders", () => {
  it("allows no frame without a payment provider", () => {
    expect(allowed("frame-src")).toEqual(["'none'"]);
    expect(allowed("frame-ancestors")).toEqual(["'none'"]);
  });

  it("allows the origins of the store's own payment provider", () => {
    const options = { paymentOrigins: ["https://js.pay.example"] };
    for (const directive of ["script-src", "connect-src", "img-src", "frame-src"]) {
      expect(allowed(directive, options)).toContain("https://js.pay.example");
    }
    expect(allowed("frame-src", options)).not.toContain("'none'");
  });
});
