import type { Tracker } from "@modulerjs/config/browser";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CONSENT_COOKIE, parseChoice } from "../consent/choice.js";
import { parseCookies } from "../data/cookies.js";
import { fakeStoreApi, type Overrides, product, Store } from "../testing/fixtures.js";

const EVERYTHING: Overrides = {
  env: {
    STORE_ANALYTICS_ADAPTER_KEYS: "stats,ads",
    STORE_ANALYTICS_STATS_SITE: "7",
    STORE_ANALYTICS_STATS_REPLAYS: "true",
    STORE_ANALYTICS_ADS_ACCOUNT: "42",
  },
};

/** @returns A tool that records its calls. */
const tool = (purposes: Tracker["purposes"]) => ({
  purposes,
  start: vi.fn<NonNullable<Tracker["start"]>>(),
  track: vi.fn<NonNullable<Tracker["track"]>>(),
});
let counter = tool([]);
let recorder = tool(["analytics"]);
let ads = tool(["marketing"]);

/** Load the modules again, so that each test starts like a new visit. */
async function visit(page?: "landing" | "referred", overrides = EVERYTHING) {
  vi.resetModules();
  const { ConsentBanner, ConsentSettingsButton } = await import("../consent/banner.js");
  const { TrackingScripts } = await import("./scripts.js");
  const { AffiliateLanding, ReferralNotice } = await import("../affiliates/affiliates.js");
  const { ProductProvider } = await import("../components/buy-area.js");
  const { StoreProvider } = await import("../client/store.js");
  const { createMessages } = await import("@modulerjs/languages/interface");
  const { toPublicConfig } = await import("../data/public-config.js");
  const { storeConfig } = await import("../testing/fixtures.js");
  const api = fakeStoreApi({
    "GET affiliates/anna": { affiliate: { name: "Anna", code: "ANNA" } },
    "POST cart/code": { cart: null, reason: null },
  });
  vi.stubGlobal("fetch", api.fetch);
  const trackers = { stats: () => [counter, recorder], ads: createAds };
  await act(async () =>
    render(
      <StoreProvider
        config={toPublicConfig(storeConfig(overrides))}
        locale="en"
        messages={createMessages("en")}
        policyVersion="7"
      >
        <ReferralNotice />
        {page === "landing" ? (
          <AffiliateLanding handle="Anna" />
        ) : (
          <ProductProvider product={product}>.</ProductProvider>
        )}
        <ConsentBanner policyPath="/cookies" />
        <ConsentSettingsButton />
        <TrackingScripts trackers={trackers} />
      </StoreProvider>,
    ),
  );
  return api;
}
const click = (name: string) => userEvent.click(screen.getByRole("button", { name }));
const cookies = () => parseCookies(document.cookie);

const createAds = vi.fn((_settings: { account: string }) => [ads]);

beforeEach(() => {
  counter = tool([]);
  recorder = tool(["analytics"]);
  ads = tool(["marketing"]);
});

describe("before a choice", () => {
  it("starts nothing but the tool that follows nobody", async () => {
    const { calls } = await visit();
    expect(counter.start).toHaveBeenCalledTimes(1);
    expect(recorder.start).not.toHaveBeenCalled();
    expect(ads.start).not.toHaveBeenCalled();
    expect(createAds).toHaveBeenCalledWith({ account: "42" });
    expect(document.cookie).toBe("");
    expect(calls.map((call) => call.route)).toEqual(["GET cart"]);
  });

  it("offers to refuse as visibly as to accept", async () => {
    await visit();
    const [refuse, accept] = ["Refuse", "Accept"].map((name) =>
      screen.getByRole("button", { name }),
    );
    expect(refuse!.className).toBe(accept!.className);
    expect(refuse!.parentElement).toBe(accept!.parentElement);
  });
});

describe("after a choice", () => {
  it("stores a refusal with its proof, loads nothing and stops asking", async () => {
    const { calls } = await visit();
    await click("Refuse");
    const choice = parseChoice(cookies().get(CONSENT_COOKIE))!;
    expect(choice).toMatchObject({ analytics: false, marketing: false, policyVersion: "7" });
    expect(calls.at(-1)).toMatchObject({
      route: "POST consent",
      body: {
        subject_id: choice.subjectId,
        policy_version: "7",
        purposes: { ANALYTICS: false, MARKETING: false },
      },
    });
    expect(ads.start).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
  });

  it("starts what was accepted, once", async () => {
    await visit();
    await click("Accept");
    expect(ads.start).toHaveBeenCalledTimes(1);
    expect(ads.start.mock.calls[0]![0]).toMatchObject({ marketing: true });
    expect(recorder.start).toHaveBeenCalledTimes(1);
    expect(counter.start).toHaveBeenCalledTimes(1);
  });

  it("follows each purpose on its own", async () => {
    await visit();
    await click("Choose");
    const boxes = screen.getAllByRole<HTMLInputElement>("checkbox");
    expect(boxes.map((box) => box.checked)).toEqual([false, false]);
    await userEvent.click(boxes[0]!);
    await click("Save my choice");
    expect(recorder.start).toHaveBeenCalledTimes(1);
    expect(ads.start).not.toHaveBeenCalled();
  });

  it("gives every tool and the store the same event id, even when a tool fails", async () => {
    const failed = vi.spyOn(console, "error").mockImplementation(() => undefined);
    counter.track.mockImplementation(() => {
      throw new Error("The tool is down");
    });
    await visit();
    await click("Accept");
    const api = fakeStoreApi({});
    vi.stubGlobal("fetch", api.fetch);
    const { track } = await import("./track.js");
    track("product.viewed", { product_id: "p", handle: "h", value: 5, currency: "eur" });
    const event = ads.track.mock.lastCall![0];
    expect(event).toMatchObject({ name: "product.viewed", properties: { product_id: "p" } });
    expect(api.calls).toMatchObject([{ route: "POST events", body: { event_id: event.eventId } }]);
    expect(failed).toHaveBeenCalled();
    failed.mockRestore();
  });

  it("asks again on demand and keeps the same pseudonymous id", async () => {
    await visit();
    await click("Refuse");
    const before = parseChoice(cookies().get(CONSENT_COOKIE))!;
    await click("Privacy choices");
    await click("Accept");
    const after = parseChoice(cookies().get(CONSENT_COOKIE))!;
    expect(after).toMatchObject({ subjectId: before.subjectId, marketing: true });
  });
});

describe("a store that asks less", () => {
  it("shows no banner when nothing needs consent", async () => {
    await visit(undefined, {
      settings: { "flags.affiliates": false },
      env: { STORE_ANALYTICS_ADAPTER_KEYS: "stats", STORE_ANALYTICS_STATS_SITE: "7" },
    });
    expect(counter.start).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("region", { name: "Your privacy" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Privacy choices" })).toBeNull();
  });

  it("asks one question when there is one purpose, and records only that one", async () => {
    await visit(undefined, {});
    expect(screen.queryByRole("button", { name: "Choose" })).toBeNull();
    await click("Accept");
    expect(parseChoice(cookies().get(CONSENT_COOKIE))).toMatchObject({
      analytics: false,
      marketing: true,
    });
  });

  it("says which tracker is missing, and goes on", async () => {
    const failed = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { TrackingScripts } = await import("./scripts.js");
    const { Store: FreshStore } = await import("../testing/fixtures.js");
    vi.stubGlobal("fetch", fakeStoreApi({}).fetch);
    await act(async () =>
      render(
        <FreshStore overrides={EVERYTHING}>
          <TrackingScripts trackers={{}} />
        </FreshStore>,
      ),
    );
    expect(failed.mock.calls.join()).toContain('the tracker of "stats" is not installed');
    failed.mockRestore();
  });
});

describe("an affiliate link", () => {
  it("shows the code and remembers the affiliate only once marketing is accepted", async () => {
    await visit("landing");
    expect(screen.getByText("Anna recommends us")).toBeDefined();
    expect(screen.getByText(/ANNA/)).toBeDefined();
    expect(cookies().has("moduler_ref")).toBe(false);
    await click("Accept");
    expect(cookies().get("moduler_ref")).toBe("anna");
  });

  it("works on any page, and applies the code in one tap without any cookie", async () => {
    window.history.replaceState(null, "", "/en/products/mug?ref=Anna");
    const { calls } = await visit("referred");
    window.history.replaceState(null, "", "/");
    expect(screen.getByText("Anna recommends us")).toBeDefined();
    await click("Apply the code");
    expect(calls.at(-1)).toMatchObject({ route: "POST cart/code", body: { code: "ANNA" } });
    expect(screen.getByText("The code ANNA applies to your cart")).toBeDefined();
    expect(cookies().has("moduler_ref")).toBe(false);
    await click("Accept");
    expect(cookies().get("moduler_ref")).toBe("anna");
  });

  it("remembers nothing after a refusal", async () => {
    await visit("landing");
    await click("Refuse");
    expect(cookies().has("moduler_ref")).toBe(false);
  });
});

it("wraps pages with the store", () => {
  expect(() => render(<Store>ok</Store>)).not.toThrow();
});
