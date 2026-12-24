import { isConsentValid } from "../consent";
import { nextAttemptAt } from "../delivery";

const now = new Date("2026-06-01T00:00:00Z");

describe("delivery retries", () => {
  it("doubles the wait", () => {
    const waits = [1, 2, 3].map((n) => (nextAttemptAt(n, now)!.getTime() - now.getTime()) / 60_000);
    expect(waits).toEqual([1, 2, 4]);
  });

  it("stops within 24 hours", () => {
    let total = 0;
    let attempts = 1;
    for (let next = nextAttemptAt(attempts, now); next; next = nextAttemptAt(++attempts, now)) {
      total += next.getTime() - now.getTime();
    }
    expect(total).toBeLessThanOrEqual(24 * 3_600_000);
    expect(total).toBeGreaterThan(12 * 3_600_000);
  });
});

describe("consent", () => {
  it("denies by default, after a refusal and after six months", () => {
    expect(isConsentValid(undefined, 182, now)).toBe(false);
    expect(isConsentValid({ granted: false, recorded_at: now }, 182, now)).toBe(false);
    const old = new Date("2025-11-30T00:00:00Z");
    expect(isConsentValid({ granted: true, recorded_at: old }, 182, now)).toBe(false);
  });

  it("allows a recent agreement", () => {
    const recent = new Date("2026-01-01T00:00:00Z");
    expect(isConsentValid({ granted: true, recorded_at: recent }, 182, now)).toBe(true);
  });
});
