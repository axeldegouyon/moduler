const DAY_S = 86_400;

/** Cookies the storefront needs to work; none is readable by scripts. */
export const COOKIES = {
  cart: { name: "moduler_cart", maxAge: 30 * DAY_S },
  customer: { name: "moduler_customer", maxAge: 30 * DAY_S },
  affiliate: { name: "moduler_affiliate", maxAge: DAY_S },
  /** The cart that became the last order, for the page that thanks the customer. */
  order: { name: "moduler_order", maxAge: DAY_S },
  /** A code asked for before the cart had a product to apply it to. */
  code: { name: "moduler_code", maxAge: DAY_S },
} as const;
/** The language the visitor chose in the switcher; the browser writes it, the proxy reads it. */
export const LOCALE_COOKIE = "moduler_locale";
export type CookieKey = keyof typeof COOKIES;

/** Reads the cookies of a request and collects those to set. */
export class CookieJar {
  readonly #values: Map<string, string>;
  readonly #changes: string[] = [];

  /** @param header The request's `cookie` header. @param isSecure Whether the store uses HTTPS. */
  constructor(
    header: string | null,
    private readonly isSecure: boolean,
  ) {
    this.#values = parseCookies(header ?? "");
  }

  /** @param key The cookie. @returns Its value, if any. */
  get(key: CookieKey): string | undefined {
    return this.#values.get(COOKIES[key].name);
  }

  /** @param name A cookie set by the browser itself. @returns Its value, if any. */
  read(name: string): string | undefined {
    return this.#values.get(name);
  }

  /** @param key The cookie. @param value Its value, or null to delete it. */
  set(key: CookieKey, value: string | null): void {
    const { name, maxAge } = COOKIES[key];
    if (value === null) this.#values.delete(name);
    else this.#values.set(name, value);
    this.#changes.push(
      [
        `${name}=${encodeURIComponent(value ?? "")}`,
        "Path=/",
        `Max-Age=${value === null ? 0 : maxAge}`,
        "HttpOnly",
        "SameSite=Lax",
        ...(this.isSecure ? ["Secure"] : []),
      ].join("; "),
    );
  }

  /** @param headers The response's headers, which receive the changes. */
  writeTo(headers: Headers): void {
    for (const change of this.#changes) headers.append("set-cookie", change);
  }
}

/**
 * Read a cookie header.
 *
 * @param header The header.
 * @returns The values by name; a malformed one is ignored.
 */
export function parseCookies(header: string): Map<string, string> {
  const values = new Map<string, string>();
  for (const pair of header.split(";")) {
    const index = pair.indexOf("=");
    if (index < 1) continue;
    try {
      values.set(pair.slice(0, index).trim(), decodeURIComponent(pair.slice(index + 1).trim()));
    } catch {
      // A cookie that cannot be decoded is not ours.
    }
  }
  return values;
}
