import { isWithdrawalOpen } from "../withdrawal-period";

describe("withdrawal period", () => {
  const delivered = new Date("2026-01-01T18:00:00Z");

  it("is open before delivery and until the end of the last day", () => {
    expect(isWithdrawalOpen(null, 14, new Date())).toBe(true);
    expect(isWithdrawalOpen(delivered, 14, new Date("2026-01-15T23:59:59Z"))).toBe(true);
    expect(isWithdrawalOpen(delivered, 14, new Date("2026-01-16T00:00:00Z"))).toBe(false);
  });
});
