/** An answer the store refused. */
export class StoreApiError extends Error {
  /** @param status The HTTP status; 0 when there is no connection. @param message Why. */
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "StoreApiError";
  }
}

export interface ApiOptions {
  method?: "GET" | "POST" | "DELETE";
  body?: object;
  query?: Record<string, string | number | readonly string[] | undefined>;
  /** Let the request finish even if the visitor leaves the page. */
  keepalive?: boolean;
}

/**
 * Call the store's own API, mounted at `/api/store`.
 *
 * @param path The route.
 * @param options What to send.
 * @returns The answer, or null when it is empty.
 * @throws {StoreApiError} If the request is refused or the network fails.
 */
export async function storeApi<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const { method = "GET", body, query = {}, keepalive } = options;
  const search = new URLSearchParams(
    Object.entries(query).flatMap(([name, value]) =>
      value === undefined ? [] : [value].flat().map((entry) => [name, String(entry)]),
    ),
  );
  let response: Response;
  try {
    response = await fetch(`/api/store/${path}${search.size > 0 ? `?${search}` : ""}`, {
      method,
      keepalive,
      headers: body ? { "content-type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new StoreApiError(0, "No connection");
  }
  const data = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) throw new StoreApiError(response.status, data?.message ?? "Refused");
  return data as T;
}
