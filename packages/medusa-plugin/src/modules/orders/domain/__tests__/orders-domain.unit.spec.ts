import { addDays, nextChargeAttempt } from "../renewal";
import { isWithdrawalOpen } from "../withdrawal-period";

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

describe("withdrawal period", () => {
  const delivered = new Date("2026-01-01T18:00:00Z");

  it("is open before delivery and until the end of the last day", () => {
    expect(isWithdrawalOpen(null, 14, new Date())).toBe(true);
    expect(isWithdrawalOpen(delivered, 14, new Date("2026-01-15T23:59:59Z"))).toBe(true);
    expect(isWithdrawalOpen(delivered, 14, new Date("2026-01-16T00:00:00Z"))).toBe(false);
  });
});
