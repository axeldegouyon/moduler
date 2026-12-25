import { describe, expect, it } from "vitest";
import { catalogSeedSchema } from "./catalog.js";
import { SUBSCRIPTION_INTERVALS_KEY, subscriptionIntervalsOf } from "./subscriptions.js";

const of = (value: unknown) => subscriptionIntervalsOf({ [SUBSCRIPTION_INTERVALS_KEY]: value });

describe("subscriptionIntervalsOf", () => {
  it("gives each interval once, the shortest first", () => {
    expect(of([60, 14, 60, 45])).toEqual([14, 45, 60]);
  });

  it("offers no subscription without intervals", () => {
    expect(of([])).toEqual([]);
    expect(subscriptionIntervalsOf(null)).toEqual([]);
    expect(subscriptionIntervalsOf({})).toEqual([]);
  });

  it.each([
    ["text", "30"],
    ["zero", [0]],
    ["a fraction", [7.5]],
    ["a negative", [30, -1]],
  ])("offers no subscription when the metadata holds %s", (_name, value) =>
    expect(of(value)).toEqual([]),
  );
});

describe("subscriptions in a catalog", () => {
  const seed = (over: object) => ({
    products: [
      {
        handle: "mug",
        title: "Mug",
        variants: [{ sku: "MUG", title: "Mug", weightG: 100, prices: { eur: 10 } }],
        ...over,
      },
    ],
  });

  it("are chosen per product, and off by default", () => {
    const [product] = catalogSeedSchema.parse(seed({})).products;
    expect(product!.subscriptionIntervalsDays).toEqual([]);
    const [other] = catalogSeedSchema.parse(seed({ subscriptionIntervalsDays: [30, 14] })).products;
    expect(other!.subscriptionIntervalsDays).toEqual([14, 30]);
  });

  it("refuse an interval that is not a number of days", () => {
    expect(catalogSeedSchema.safeParse(seed({ subscriptionIntervalsDays: [0] })).success).toBe(
      false,
    );
  });
});
