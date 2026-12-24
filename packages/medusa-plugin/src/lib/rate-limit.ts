const WINDOW_MS = 60_000;
const MAX_KEYS = 50_000;

/**
 * Counts requests per key in one-minute windows. Counters live in this process: a store
 * runs one API server, and several would each allow the full number.
 */
export class RateLimiter {
  readonly #windows = new Map<string, { startedAt: number; count: number }>();

  /**
   * Count a request.
   *
   * @param key Who makes the request, and which limit it uses.
   * @param limit How many requests a minute are accepted.
   * @param now The current time.
   * @returns False when the limit is exceeded.
   */
  accept(key: string, limit: number, now: number = Date.now()): boolean {
    const window = this.#windows.get(key);
    if (!window || now - window.startedAt >= WINDOW_MS) {
      if (this.#windows.size >= MAX_KEYS) this.#discardExpired(now);
      this.#windows.set(key, { startedAt: now, count: 1 });
      return limit >= 1;
    }
    window.count += 1;
    return window.count <= limit;
  }

  /**
   * Free the memory of past windows, or of every window during a flood of new addresses.
   *
   * @param now The current time.
   */
  #discardExpired(now: number): void {
    for (const [key, window] of this.#windows) {
      if (now - window.startedAt >= WINDOW_MS) this.#windows.delete(key);
    }
    if (this.#windows.size >= MAX_KEYS) this.#windows.clear();
  }
}
