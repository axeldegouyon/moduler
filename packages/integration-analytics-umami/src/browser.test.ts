import type { TrackingEvent } from "@modulerjs/config/browser";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { umamiTrackers } from "./browser.js";
import { umami } from "./index.js";

const settings = {
  scriptUrl: "https://stats.example.com/script.js",
  websiteId: "site",
  sessionReplay: false,
};
const sale: TrackingEvent = {
  name: "order.placed",
  eventId: "e1",
  properties: { value: 50, currency: "eur", items: [{ product_id: "p1", quantity: 2 }] },
};
const scripts = () => [...document.head.querySelectorAll("script")];

beforeEach(() => {
  document.head.replaceChildren();
  vi.stubGlobal("umami", undefined);
});

describe("umami", () => {
  it("counts everyone, and ignores the tokens of email links", () => {
    const trackers = umamiTrackers(settings);
    expect(trackers.map(({ purposes }) => purposes)).toEqual([[]]);
    trackers[0]!.start!(null);
    expect(scripts()[0]!.dataset).toMatchObject({ websiteId: "site", excludeHash: "true" });
  });

  it("records sessions only for those who agree to analytics", () => {
    const [, replay] = umamiTrackers({ ...settings, sessionReplay: true });
    expect(replay!.purposes).toEqual(["analytics"]);
    replay!.start!(null);
    expect(scripts()[0]!.src).toBe("https://stats.example.com/recorder.js");
    const purposesOf = (sessionReplay: boolean) => umami.purposes!({ ...settings, sessionReplay });
    expect([purposesOf(false), purposesOf(true)]).toEqual([[], ["ANALYTICS"]]);
  });

  it("gives the events that happened before its script was ready, with their revenue", async () => {
    const [tracker] = umamiTrackers(settings);
    tracker!.start!(null);
    tracker!.track!(sale);
    const track = vi.fn();
    vi.stubGlobal("umami", { track });
    scripts()[0]!.dispatchEvent(new Event("load"));
    await vi.waitFor(() =>
      expect(track).toHaveBeenCalledWith("purchase", { revenue: 50, currency: "EUR" }),
    );
  });

  it("allows the address its data goes to, when it is another one", () => {
    const origins = umami.origins!(
      { ...settings, hostUrl: "https://collect.example.com" },
      { countries: [] },
    );
    expect(origins).toEqual({
      script: ["https://stats.example.com"],
      connect: ["https://collect.example.com"],
    });
    umamiTrackers({ ...settings, hostUrl: "https://collect.example.com" })[0]!.start!(null);
    expect(scripts()[0]!.dataset.hostUrl).toBe("https://collect.example.com");
  });
});
