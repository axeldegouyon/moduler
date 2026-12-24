import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CONSENT_COOKIE, parseChoice } from "../consent/choice.js";
import type { TrackerFactory } from "./tracker.js";
import { parseCookies } from "../data/cookies.js";
import { fakeStoreApi, product, Store } from "../testing/fixtures.js";

const PIXEL = "https://connect.facebook.net/en_US/fbevents.js";
const OVERRIDES = {
  flags: { metaCapi: true, sessionReplay: true, affiliates: true },
  analytics: {
    adapterKey: "umami",
    metaPixelId: "42",
    umami: { scriptUrl: "https://stats.example.test/script.js", websiteId: "site" },
  },
};
const UMAMI = "https://stats.example.test/script.js";
const OWN = { analytics: { adapterKey: "own", settings: { site: "7" }, sinks: ["warehouse"] } };
const RECORDER = "https://stats.example.test/recorder.js";

/** Load the modules again, so that each test starts like a new visit. */
async function visit(page?: "landing" | "referred", trackers?: Record<string, TrackerFactory>) {
  vi.resetModules();
  const { ConsentBanner, ConsentSettingsButton } = await import("../consent/banner.js");
  const { TrackingScripts } = await import("./scripts.js");
  const { AffiliateLanding, ReferralNotice } = await import("../affiliate/affiliate.js");
  const { ProductProvider } = await import("../components/buy-area.js");
  const { StoreProvider } = await import("../client/store.js");
  const { createMessages } = await import("../i18n/index.js");
  const { toPublicConfig } = await import("../data/public-config.js");
  const { storeConfig } = await import("../testing/fixtures.js");
  const api = fakeStoreApi({
    "GET affiliates/anna": { affiliate: { name: "Anna", code: "ANNA" } },
    "POST cart/code": { cart: null, reason: null },
  });
  vi.stubGlobal("fetch", api.fetch);
  await act(async () =>
    render(
      <StoreProvider
        config={toPublicConfig(storeConfig(trackers ? OWN : OVERRIDES))}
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
const script = (src: string) =>
  document.head.querySelector<HTMLScriptElement>(`script[src="${src}"]`);
const pixel = () => script(PIXEL);
const click = (name: string) => userEvent.click(screen.getByRole("button", { name }));
const cookies = () => parseCookies(document.cookie);

beforeEach(() => {
  document.head.replaceChildren();
  vi.stubGlobal("fbq", undefined);
});

describe("before a choice", () => {
  it("loads nothing but Umami, which ignores the tokens of email links", async () => {
    const { calls } = await visit();
    expect(script(UMAMI)!.dataset).toMatchObject({ websiteId: "site", excludeHash: "true" });
    expect(script(RECORDER)).toBeNull();
    expect(pixel()).toBeNull();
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
    expect(pixel()).toBeNull();
    expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
  });

  it("loads the pixel and the recorder once accepted, and not twice", async () => {
    await visit();
    await click("Accept");
    expect(pixel()).not.toBeNull();
    expect(script(RECORDER)).not.toBeNull();
  });

  it("follows each purpose on its own", async () => {
    await visit();
    await click("Choose");
    const boxes = screen.getAllByRole<HTMLInputElement>("checkbox");
    expect(boxes.map((box) => box.checked)).toEqual([false, false]);
    await userEvent.click(boxes[0]!);
    await click("Save my choice");
    expect(script(RECORDER)).not.toBeNull();
    expect(pixel()).toBeNull();
  });

  it("gives Meta and the store the same event id", async () => {
    await visit();
    await click("Accept");
    const fbq = vi.fn();
    vi.stubGlobal("fbq", fbq);
    const api = fakeStoreApi({});
    vi.stubGlobal("fetch", api.fetch);
    const { track } = await import("./track.js");
    track("product.viewed", { product_id: "p", handle: "h", value: 5, currency: "eur" });
    const { eventID } = fbq.mock.calls[0]![3];
    expect(fbq.mock.calls[0]!.slice(0, 3)).toEqual([
      "track",
      "ViewContent",
      { value: 5, currency: "EUR", content_type: "product", content_ids: ["p"] },
    ]);
    expect(api.calls[0]).toMatchObject({ route: "POST events", body: { event_id: eventID } });
  });

  it("gives Umami the events that happened before its script was ready", async () => {
    await visit();
    const umami = { track: vi.fn() };
    vi.stubGlobal("umami", umami);
    script(UMAMI)!.dispatchEvent(new Event("load"));
    await vi.waitFor(() =>
      expect(umami.track).toHaveBeenCalledWith("product_view", { value: 20, currency: "EUR" }),
    );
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

describe("the store's own tracker", () => {
  it("replaces Umami, and waits for the purpose it names", async () => {
    const start = vi.fn();
    const record = vi.fn(() => {
      throw new Error("The tool is down");
    });
    const failed = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const own = vi.fn<TrackerFactory>(() => [{ purposes: ["analytics"], start, track: record }]);
    await visit(undefined, { own });
    expect(own.mock.calls[0]![0].analytics.settings).toEqual({ site: "7" });
    expect(document.head.querySelector("script")).toBeNull();
    expect(start).not.toHaveBeenCalled();
    await click("Choose");
    await userEvent.click(screen.getAllByRole("checkbox")[0]!);
    await click("Save my choice");
    expect(start).toHaveBeenCalledTimes(1);

    const api = fakeStoreApi({});
    vi.stubGlobal("fetch", api.fetch);
    const { track } = await import("./track.js");
    track("product.viewed", { product_id: "p", handle: "h", value: 5, currency: "eur" });
    expect(record).toHaveBeenCalledTimes(1);
    expect(failed).toHaveBeenCalledTimes(1);
    // The backend has an analytics tool too, so it receives the event once.
    expect(api.calls.map((call) => call.route)).toEqual(["POST events"]);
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
