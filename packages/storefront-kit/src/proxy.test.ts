// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { storeProxy, type StoreProxyOptions } from "./proxy.js";
import { type Overrides, baseConfig } from "./testing/fixtures.js";

/** @returns The answer to a visitor who reads French. */
function visit(path: string, over: Overrides = {}, options?: StoreProxyOptions, cookie = "") {
  const request = new NextRequest(`http://localhost:3000${path}`, {
    headers: { "accept-language": "fr", cookie },
  });
  return storeProxy(baseConfig(over), options)(request);
}

const NO_STRIPE = { STORE_PAYMENTS_STRIPE_PUBLISHABLE_KEY: "" };

/** @returns The sources one directive allows. */
async function allowed(directive: string, ...rest: [Overrides?, StoreProxyOptions?]) {
  const policy = (await visit("/en", ...rest)).headers.get("content-security-policy")!;
  const rule = policy.split("; ").find((entry) => entry.startsWith(`${directive} `))!;
  return rule.split(" ").slice(1);
}

describe("storeProxy", () => {
  it("adds the language an address lacks", async () => {
    expect((await visit("/r/anna?x=1")).headers.get("location")).toBe(
      "http://localhost:3000/fr/r/anna?x=1",
    );
    expect((await visit("/en/r/anna")).headers.get("location")).toBeNull();
  });

  it("prefers the language the visitor chose, when the store still has it", async () => {
    const home = async (cookie: string) =>
      (await visit("/", {}, undefined, cookie)).headers.get("location")!.split("/").at(-1);
    expect(await home("moduler_locale=en")).toBe("en");
    expect(await home("moduler_locale=xx")).toBe("fr");
  });

  it("allows only the third parties the store uses", async () => {
    const scripts = await allowed("script-src");
    expect(scripts).toContain("https://js.stripe.com");
    expect(scripts.join(" ")).not.toMatch(/ads\.example|unsafe-eval/);
    for (const kind of ["frame-src", "connect-src"]) {
      expect(await allowed(kind)).toEqual(
        expect.arrayContaining(["https://link.com", "https://*.link.com"]),
      );
    }
    expect(await allowed("frame-ancestors")).toEqual(["'none'"]);
    expect(await allowed("frame-src", { env: NO_STRIPE })).toEqual(["'none'"]);
    const env = { STORE_ANALYTICS_ADAPTER_KEYS: "ads", STORE_ANALYTICS_ADS_ACCOUNT: "1" };
    expect(await allowed("script-src", { env })).toContain("https://ads.example.test");
    expect(await allowed("connect-src", { env })).not.toContain("https://ads.example.test");
  });

  it("gives each integration the origins it declares, and those of nobody else", async () => {
    const over = {
      env: {
        ...NO_STRIPE,
        STORE_PAYMENTS_WALLET_CLIENT_ID: "1",
        STORE_ANALYTICS_ADAPTER_KEYS: "stats",
        STORE_ANALYTICS_STATS_SITE: "1",
        STORE_ANALYTICS_ADS_ACCOUNT: "1",
      },
    };
    expect(await allowed("frame-src", over)).toEqual(["https://pay.example.test"]);
    expect(await allowed("connect-src", over)).toEqual(["'self'", "https://stats.example.test"]);
  });

  it("requires HTTPS everywhere but on the developer's machine", async () => {
    const online = { env: { STORE_DOMAIN: "shop.example" } };
    expect((await visit("/en", online)).headers.get("strict-transport-security")).toContain(
      "max-age",
    );
    expect((await visit("/en")).headers.has("strict-transport-security")).toBe(false);
  });

  describe("with old addresses", () => {
    const redirects = { backendUrl: "http://backend.test", publishableKey: "pk_1" };
    const answerWith = (list: object[]) => {
      const read = vi.fn(async () => Response.json({ redirects: list }));
      vi.stubGlobal("fetch", read);
      return read;
    };
    const proxy = () => {
      const run = storeProxy(baseConfig(), { redirects });
      return async (path: string) => {
        const answer = await run(new NextRequest(`http://localhost:3000${path}`));
        return [answer.status, answer.headers.get("location")?.replace(/^.*3000/, "")];
      };
    };
    const LIST = [
      { kind: "PRODUCT", locale: "", from: "lamp", to: "oak-lamp" },
      { kind: "CATEGORY", locale: "", from: "lights", to: "lamps" },
      { kind: "PAGE", locale: "fr", from: "blog/lampe", to: "blog/choisir-une-lampe" },
    ];
    afterEach(() => {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    });

    it("sends each one to the new one for good, with what follows it", async () => {
      const read = answerWith(LIST);
      const open = proxy();
      expect(await open("/en/products/lamp?utm=1")).toEqual([301, "/en/products/oak-lamp?utm=1"]);
      expect(await open("/fr/bundles/lamp")).toEqual([301, "/fr/bundles/oak-lamp"]);
      expect(await open("/en/categories/lights/page/2")).toEqual([
        301,
        "/en/categories/lamps/page/2",
      ]);
      // A country uses the pages of its language, and another language has its own addresses.
      expect(await open("/fr-BE/blog/lampe")).toEqual([301, "/fr-BE/blog/choisir-une-lampe"]);
      expect(await open("/en/blog/lampe")).toEqual([200, undefined]);
      expect(await open("/en/products/oak-lamp")).toEqual([200, undefined]);
      expect(read).toHaveBeenCalledTimes(1);
    });

    it("keeps the last list while the backend does not answer", async () => {
      vi.useFakeTimers();
      answerWith(LIST);
      const open = proxy();
      await open("/en");
      const failing = vi.fn().mockRejectedValue(new Error("down"));
      vi.stubGlobal("fetch", failing);
      vi.advanceTimersByTime(31_000);
      await open("/en");
      await vi.waitFor(() => expect(failing).toHaveBeenCalledTimes(1));
      expect(await open("/en/products/lamp")).toEqual([301, "/en/products/oak-lamp"]);
    });

    it("reads the list again before it answers, when nobody came for a while", async () => {
      vi.useFakeTimers();
      answerWith([]);
      const open = proxy();
      await open("/en");
      answerWith(LIST);
      vi.advanceTimersByTime(61_000);
      expect(await open("/en/products/lamp")).toEqual([301, "/en/products/oak-lamp"]);
    });

    it("opens the pages when there never was an answer", async () => {
      vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));
      expect(await proxy()("/en/products/lamp")).toEqual([200, undefined]);
    });
  });
});
