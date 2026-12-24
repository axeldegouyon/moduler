import Medusa from "@medusajs/js-sdk";

const TIMEOUT_MS = 15_000;
/** Cache tag of everything that comes from the catalog. */
export const CATALOG_TAG = "catalog";
/** How long a catalog page may be out of date when the backend cannot say it changed. */
const CATALOG_MAX_AGE_S = 300;

/** An answer the backend refused. */
export class BackendError extends Error {
  /**
   * @param status The HTTP status; 503 when the backend did not answer.
   * @param message Its message, which never holds internal details.
   */
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "BackendError";
  }
}

export interface BackendRequest {
  method?: "GET" | "POST" | "DELETE";
  body?: Record<string, unknown>;
  query?: Record<string, unknown>;
  /** The session of a customer or an affiliate. */
  token?: string;
  /** The visitor's address, so that limits count visitors and not the storefront. */
  ip?: string;
  /** Keep the answer in Next's cache until the catalog changes. */
  cached?: boolean;
}

export interface BackendOptions {
  /** Where the backend is reached from the storefront's server. */
  url: string;
  /** The storefront's key, or how to read it once the store has been seeded. */
  publishableKey: string | (() => string);
}

/** The only way the storefront reaches the backend, always from the server. */
export class Backend {
  readonly #options: BackendOptions;
  #sdk: Medusa | undefined;

  /** @param options Where the backend is and the storefront's public key. */
  constructor(options: BackendOptions) {
    this.#options = options;
  }

  /** @returns The client, built with the first request. */
  private client(): Medusa {
    const { url, publishableKey: key } = this.#options;
    return (this.#sdk ??= new Medusa({
      baseUrl: url,
      publishableKey: typeof key === "string" ? key : key(),
      auth: { type: "jwt", jwtTokenStorageMethod: "nostore" },
    }));
  }

  /**
   * Call a store route.
   *
   * @param path The route.
   * @param request What to send.
   * @returns The JSON answer; null when it is empty.
   * @throws {BackendError} If the backend refuses or does not answer.
   */
  async call<T>(path: string, request: BackendRequest = {}): Promise<T> {
    const { client } = this.client();
    const { method = "GET", body, query, token, ip, cached } = request;
    try {
      const answer = await client.fetch<Response>(path, {
        method,
        body,
        query,
        headers: {
          // With a JSON type here, the SDK fails on the answers without one, such as a bare 202.
          accept: "*/*",
          ...(token && { authorization: `Bearer ${token}` }),
          ...(ip && { "x-forwarded-for": ip }),
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        ...(cached
          ? { next: { tags: [CATALOG_TAG], revalidate: CATALOG_MAX_AGE_S } }
          : { cache: "no-store" }),
      } as never);
      const isJson = answer.headers.get("content-type")?.includes("json");
      return (isJson ? await answer.json() : null) as T;
    } catch (error) {
      const { status, message } = error as { status?: number; message?: string };
      if (status && status < 500) throw new BackendError(status, message ?? "Refused");
      throw new BackendError(503, "The store does not answer");
    }
  }
}
