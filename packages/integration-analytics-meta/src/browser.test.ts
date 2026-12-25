import type { TrackingEvent } from "@modulerjs/config/browser";
import { expect, it } from "vitest";
import { metaTrackers } from "./browser.js";

const choice = { subjectId: "s1", analytics: false, marketing: true, policyVersion: "1", at: 0 };
const sale: TrackingEvent = {
  name: "order.placed",
  eventId: "e1",
  properties: { value: 50, currency: "eur", items: [{ product_id: "p1", quantity: 2 }] },
};

it("queues the commands of the Pixel in its own format, until its script is ready", () => {
  const [pixel] = metaTrackers({ pixelId: "42" });
  expect(pixel!.purposes).toEqual(["marketing"]);
  pixel!.start!(choice);
  pixel!.track!(sale);
  const { src } = document.head.querySelector("script")!;
  expect(src).toBe("https://connect.facebook.net/en_US/fbevents.js");
  const { fbq } = window as unknown as { fbq: { queue: unknown[]; version: string } };
  expect(fbq.version).toBe("2.0");
  expect(fbq.queue).toEqual([
    ["init", "42", { external_id: "s1" }],
    ["track", "PageView"],
    [
      "track",
      "Purchase",
      {
        value: 50,
        currency: "EUR",
        content_type: "product",
        content_ids: ["p1"],
        contents: [{ id: "p1", quantity: 2 }],
        num_items: 2,
      },
      { eventID: "e1" },
    ],
  ]);
});
