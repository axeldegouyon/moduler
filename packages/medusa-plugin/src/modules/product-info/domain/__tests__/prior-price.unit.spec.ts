import { lowestPriorPrice } from "../prior-price";

const day = (day: string, amount: number, onSale = false) => ({ day, amount, onSale });

describe("lowestPriorPrice", () => {
  it("gives the lowest price of the 30 days before the sale", () => {
    const history = [
      day("2026-10-01", 5),
      day("2026-11-10", 18),
      day("2026-11-20", 20),
      day("2026-12-01", 15, true),
      day("2026-12-02", 14, true),
    ];
    expect(lowestPriorPrice(history)).toBe(18);
  });

  it("counts an earlier sale, so that a short price rise hides nothing", () => {
    const history = [
      day("2026-11-10", 12, true),
      day("2026-11-20", 25),
      day("2026-12-01", 15, true),
    ];
    expect(lowestPriorPrice(history)).toBe(12);
  });

  it.each([
    ["is not on sale", [day("2026-11-10", 20, true), day("2026-11-20", 20)]],
    ["was never sold at another price", [day("2026-11-20", 15, true)]],
    ["has no price in the 30 days before", [day("2026-01-01", 20), day("2026-11-20", 15, true)]],
    ["has no history", []],
  ])("gives nothing when the variant %s", (_reason, history) => {
    expect(lowestPriorPrice(history)).toBeNull();
  });
});
