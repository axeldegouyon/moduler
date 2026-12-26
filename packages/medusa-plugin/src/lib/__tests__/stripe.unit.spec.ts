import { stripeUnits } from "../stripe";

describe("stripeUnits", () => {
  it.each([
    ["eur", 100],
    ["jpy", 1],
    ["ugx", 100],
    ["kwd", 1000],
  ])("counts %s in units of 1/%s", (currency, units) => {
    expect(stripeUnits(currency)).toBe(units);
  });
});
