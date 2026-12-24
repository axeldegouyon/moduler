import { RateLimiter } from "../rate-limit";

describe("RateLimiter", () => {
  it("refuses requests over the limit until the next minute, per key", () => {
    const limiter = new RateLimiter();
    const accepted = [1, 2, 3].map(() => limiter.accept("a", 2, 1000));
    expect(accepted).toEqual([true, true, false]);
    expect(limiter.accept("b", 2, 1000)).toBe(true);
    expect(limiter.accept("a", 2, 61_000)).toBe(true);
  });

  it("keeps a bounded number of keys", () => {
    const limiter = new RateLimiter();
    for (let key = 0; key < 50_001; key++) limiter.accept(String(key), 1, 1000);
    expect(limiter.accept("50000", 1, 1000)).toBe(false);
    expect(limiter.accept("0", 1, 1000)).toBe(true);
  });
});
