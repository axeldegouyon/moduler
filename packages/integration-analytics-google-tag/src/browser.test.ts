import type { TrackingEvent } from "@modulerjs/config/browser";
import { beforeEach, describe, expect, it } from "vitest";
import { googleTagTrackers } from "./browser.js";
import { googleTag } from "./index.js";

const choice = { subjectId: "s1", analytics: false, marketing: true, policyVersion: "1", at: 0 };
const sale: TrackingEvent = {
  name: "order.placed",
  eventId: "e1",
  properties: { value: 50, currency: "eur", items: [{ product_id: "p1", quantity: 2 }] },
};
const page = window as unknown as { dataLayer?: IArguments[] };
const commands = () => page.dataLayer!.map((command) => [...command]);

beforeEach(() => {
  delete page.dataLayer;
  document.head.replaceChildren();
});

describe("googleTag", () => {
  it("tells the consent first, then loads the tag", () => {
    const [tag] = googleTagTrackers({ tagId: "AW-1" });
    expect(tag!.purposes).toEqual(["marketing"]);
    tag!.start!(choice);
    expect(commands().map(([name, value]) => [name, value])).toEqual([
      ["consent", "default"],
      ["consent", "update"],
      ["js", expect.any(Date)],
      ["config", "AW-1"],
    ]);
    expect(Object.values(commands()[0]![2] as object)).toEqual(Array(4).fill("denied"));
    expect(commands()[1]![2]).toEqual({
      ad_storage: "granted",
      ad_user_data: "granted",
      ad_personalization: "granted",
      analytics_storage: "denied",
    });
    // Google ignores commands that are plain arrays.
    expect(Array.isArray(page.dataLayer![0])).toBe(false);
    expect(document.head.querySelector("script")!.src).toBe(
      "https://www.googletagmanager.com/gtag/js?id=AW-1",
    );
  });

  it("counts a purchase once, with its value and its products", () => {
    const [tag] = googleTagTrackers({ tagId: "AW-1", purchaseLabel: "buy" });
    tag!.track!(sale);
    expect(commands()).toEqual([
      [
        "event",
        "purchase",
        {
          value: 50,
          currency: "EUR",
          transaction_id: "e1",
          items: [{ id: "p1", quantity: 2, google_business_vertical: "retail" }],
        },
      ],
      [
        "event",
        "conversion",
        { send_to: "AW-1/buy", value: 50, currency: "EUR", transaction_id: "e1" },
      ],
    ]);
  });

  it("sends no conversion without a label, or before a purchase", () => {
    googleTagTrackers({ tagId: "AW-1" })[0]!.track!(sale);
    googleTagTrackers({ tagId: "AW-1", purchaseLabel: "buy" })[0]!.track!({
      name: "product.viewed",
      eventId: "e2",
      properties: { product_id: "p1" },
    });
    expect(commands().map(([, name]) => name)).toEqual(["purchase", "view_item"]);
  });

  it("allows the Google domain of each country", () => {
    const origins = googleTag.origins!({ tagId: "AW-1" }, { countries: ["fr", "mt"] });
    expect(origins.connect).toEqual(
      expect.arrayContaining(["https://www.google.fr", "https://www.google.com.mt"]),
    );
    expect(origins.frame).toEqual(["https://www.googletagmanager.com"]);
  });
});
