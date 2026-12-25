import { addDays, nextChargeAttempt } from "../renewal";

describe("renewal dates", () => {
  it("adds days across months and leap years", () => {
    expect(addDays("2026-01-31", 30)).toBe("2026-03-02");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  });

  it("spreads three attempts over seven days", () => {
    const retry = { attempts: 3, overDays: 7 };
    const start = new Date("2026-01-01T00:00:00Z");
    const second = nextChargeAttempt(1, retry, start)!;
    const third = nextChargeAttempt(2, retry, second)!;
    expect(third.toISOString()).toBe("2026-01-08T00:00:00.000Z");
    expect(nextChargeAttempt(3, retry, third)).toBeNull();
  });

  it("does not retry when the store allows one attempt", () => {
    expect(nextChargeAttempt(1, { attempts: 1, overDays: 7 }, new Date())).toBeNull();
  });
});
