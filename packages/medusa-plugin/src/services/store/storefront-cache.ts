import { setTimeout as sleep } from "node:timers/promises";

const TIMEOUT_MS = 5_000;
/** An import changes many products at once: one refresh is enough for all of them. */
const GATHER_MS = 1_000;
/** Header that carries the secret shared with the storefront. */
export const REVALIDATE_HEADER = "x-moduler-revalidate";

/** Tells the storefront that the catalog changed, so that its cached pages are rebuilt. */
export class StorefrontCache {
  #next: Promise<void> | null = null;

  /**
   * @param storefrontUrl The storefront, reached from the backend.
   * @param secret The secret shared with it; without one, pages expire by themselves.
   * @param logger Where a storefront that does not answer is reported.
   * @param http The HTTP client.
   * @param gatherMs How long a refresh waits for other changes.
   */
  constructor(
    private readonly storefrontUrl: string,
    private readonly secret: string | undefined,
    private readonly logger: { warn(message: string): void },
    private readonly http: typeof fetch = (input, init) => fetch(input, init),
    private readonly gatherMs = GATHER_MS,
  ) {}

  /** Expire the catalog pages. A failure is only logged: the pages expire on their own soon. */
  async expireCatalog(): Promise<void> {
    if (!this.secret) return;
    this.#next ??= sleep(this.gatherMs).then(() => {
      // A change that comes from now on may be too late for this refresh: it starts another.
      this.#next = null;
      return this.refresh(this.secret!);
    });
    await this.#next;
  }

  /** @param secret The secret shared with the storefront. */
  private async refresh(secret: string): Promise<void> {
    try {
      const response = await this.http(`${this.storefrontUrl}/api/store/revalidate`, {
        method: "POST",
        headers: { [REVALIDATE_HEADER]: secret },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) this.logger.warn(`The storefront refused to refresh (${response.status})`);
    } catch {
      this.logger.warn("The storefront did not answer the refresh");
    }
  }
}
