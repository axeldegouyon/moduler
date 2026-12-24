const HOSTS = {
  sandbox: "https://api-m.sandbox.paypal.com",
  live: "https://api-m.paypal.com",
} as const;
const TIMEOUT_MS = 20_000;
const TOKEN_MARGIN_MS = 60_000;

/** Currencies PayPal accepts without decimals. */
const WHOLE_CURRENCIES = new Set(["HUF", "JPY", "TWD"]);

export interface PayPalCredentials {
  clientId: string;
  clientSecret: string;
  environment: keyof typeof HOSTS;
}

export interface Money {
  currency_code: string;
  value: string;
}

/** Raised when PayPal refuses a request. It never carries the request or personal data. */
export class PayPalError extends Error {
  /**
   * @param status The HTTP status; 0 when PayPal could not be reached.
   * @param issue PayPal's code for the problem.
   * @param debugId The id PayPal support asks for.
   */
  constructor(
    readonly status: number,
    readonly issue: string,
    readonly debugId: string | null = null,
  ) {
    super(`PayPal refused the request: ${issue} (${status})`);
    this.name = "PayPalError";
  }

  /** True when the same request may work later. */
  get retryable(): boolean {
    return this.status === 0 || this.status === 429 || this.status >= 500;
  }
}

/**
 * Write an amount the way PayPal expects it.
 *
 * @param amount The amount.
 * @param currency The currency code, in any case.
 * @returns PayPal's money object.
 */
export function toMoney(amount: number, currency: string): Money {
  const currency_code = currency.toUpperCase();
  return { currency_code, value: amount.toFixed(WHOLE_CURRENCIES.has(currency_code) ? 0 : 2) };
}

/** HTTP client of PayPal's REST API. */
export class PayPalClient {
  #token: { value: string; expiresAt: number } | null = null;

  /** @param credentials The store's PayPal app. @param http The HTTP client. */
  constructor(
    private readonly credentials: PayPalCredentials,
    private readonly http: typeof fetch = (input, init) => fetch(input, init),
  ) {}

  /**
   * Call PayPal.
   *
   * @param method The HTTP method.
   * @param path The path, with its version.
   * @param body The JSON body.
   * @param idempotencyKey Makes a repeated request return the first result.
   * @returns The response, or an empty object when it has no content.
   * @throws {PayPalError} If PayPal refuses the request or cannot be reached.
   */
  async request<T>(
    method: "GET" | "POST" | "PATCH",
    path: string,
    body?: unknown,
    idempotencyKey?: string,
  ): Promise<T> {
    const response = await this.send(path, {
      method,
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${await this.accessToken()}`,
        prefer: "return=representation",
        ...(idempotencyKey && { "paypal-request-id": idempotencyKey }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    return (text ? JSON.parse(text) : {}) as T;
  }

  /**
   * Ask PayPal whether a webhook is really from it.
   *
   * @param webhookId The id of the webhook in the store's PayPal app.
   * @param rawBody The exact body received.
   * @param headers The headers received.
   * @returns True when the signature is valid.
   * @throws {PayPalError} If PayPal cannot be reached.
   */
  async verifyWebhook(
    webhookId: string,
    rawBody: string,
    headers: Readonly<Record<string, unknown>>,
  ): Promise<boolean> {
    const names = {
      auth_algo: "paypal-auth-algo",
      cert_url: "paypal-cert-url",
      transmission_id: "paypal-transmission-id",
      transmission_sig: "paypal-transmission-sig",
      transmission_time: "paypal-transmission-time",
    };
    const fields = Object.entries(names).map(([field, name]) => [field, headers[name]] as const);
    if (fields.some(([, value]) => typeof value !== "string")) return false;
    const signature = JSON.stringify({ ...Object.fromEntries(fields), webhook_id: webhookId });
    const response = await this.send("/v1/notifications/verify-webhook-signature", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${await this.accessToken()}`,
      },
      // The signature covers the exact bytes, so the event is not parsed and written again.
      body: `${signature.slice(0, -1)},"webhook_event":${rawBody}}`,
    });
    const result = (await response.json()) as { verification_status?: string };
    return result.verification_status === "SUCCESS";
  }

  /** @returns A valid access token. @throws {PayPalError} If the credentials are refused. */
  private async accessToken(): Promise<string> {
    if (this.#token && this.#token.expiresAt > Date.now()) return this.#token.value;
    const { clientId, clientSecret } = this.credentials;
    const response = await this.send("/v1/oauth2/token", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
      },
      body: "grant_type=client_credentials",
    });
    const token = (await response.json()) as { access_token: string; expires_in: number };
    this.#token = {
      value: token.access_token,
      expiresAt: Date.now() + token.expires_in * 1000 - TOKEN_MARGIN_MS,
    };
    return token.access_token;
  }

  /**
   * Send a request.
   *
   * @param path The path.
   * @param init The request.
   * @returns A successful response.
   * @throws {PayPalError} If the status is not a success or PayPal cannot be reached.
   */
  private async send(path: string, init: RequestInit): Promise<Response> {
    let response: Response;
    try {
      response = await this.http(`${HOSTS[this.credentials.environment]}${path}`, {
        ...init,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new PayPalError(0, "UNREACHABLE");
    }
    if (response.ok) return response;
    const error = (await response.json().catch(() => ({}))) as {
      name?: string;
      debug_id?: string;
      details?: { issue?: string }[];
    };
    throw new PayPalError(
      response.status,
      error.details?.[0]?.issue ?? error.name ?? "UNKNOWN",
      error.debug_id ?? null,
    );
  }
}
