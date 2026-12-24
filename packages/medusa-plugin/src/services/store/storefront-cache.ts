const TIMEOUT_MS = 5_000;
/** Header that carries the secret shared with the storefront. */
export const REVALIDATE_HEADER = "x-moduler-revalidate";

/** Tells the storefront that the catalog changed, so that its cached pages are rebuilt. */
export class StorefrontCache {
  /**
   * @param storefrontUrl The storefront, reached from the backend.
   * @param secret The secret shared with it; without one, pages expire by themselves.
   * @param logger Where a storefront that does not answer is reported.
   * @param http The HTTP client.
   */
  constructor(
    private readonly storefrontUrl: string,
    private readonly secret: string | undefined,
    private readonly logger: { warn(message: string): void },
    private readonly http: typeof fetch = (input, init) => fetch(input, init),
  ) {}

  /** Expire the catalog pages. A failure is only logged: the pages expire on their own soon. */
  async expireCatalog(): Promise<void> {
    if (!this.secret) return;
    try {
      const response = await this.http(`${this.storefrontUrl}/api/store/revalidate`, {
        method: "POST",
        headers: { [REVALIDATE_HEADER]: this.secret },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) this.logger.warn(`The storefront refused to refresh (${response.status})`);
    } catch {
      this.logger.warn("The storefront did not answer the refresh");
    }
  }
}
