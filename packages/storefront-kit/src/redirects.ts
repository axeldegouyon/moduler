import { type BaseConfig, translationFor } from "@modulerjs/config";

/** How long the list of the old addresses is kept before it is read again. */
const FRESH_MS = 30_000;
/** Past this age, which only a quiet store reaches, the list is read before it is used. */
const STALE_MS = 60_000;
/** A visitor never waits longer than this for the list. */
const TIMEOUT_MS = 2_000;

/** Where the old addresses are read. */
export interface RedirectSource {
  /** Where the backend is reached from the storefront's server. */
  backendUrl: string;
  /** The storefront's key, or how to read it once the store has been seeded. */
  publishableKey: string | (() => string);
}

interface RawRedirect {
  kind: "PRODUCT" | "CATEGORY" | "PAGE";
  /** Empty when the address is the same in every language. */
  locale: string;
  from: string;
  to: string;
}

/** New addresses by old one, then by language. */
type Addresses = ReadonlyMap<string, Readonly<Record<string, string>>>;
/** The language of an address that is the same in all of them. */
const EVERY = "*";

/** Knows where the old addresses of products, categories and pages lead now. */
export class Redirects {
  #addresses: Addresses = new Map();
  #readAt = 0;
  #reading: Promise<void> | null = null;

  /**
   * @param source Where the backend is.
   * @param config The languages of the store.
   * @param now The time, for tests.
   */
  constructor(
    private readonly source: RedirectSource,
    private readonly config: Pick<BaseConfig, "locales">,
    private readonly now: () => number = Date.now,
  ) {}

  /**
   * Find where an address leads now.
   *
   * @param pathname The address, with its language.
   * @returns The new address, or null when it has not changed.
   */
  async find(pathname: string): Promise<string | null> {
    // On a busy store nobody waits. On a quiet one, the first visitor can be a search engine that
    // follows an old address: an old list would tell it that the page is gone.
    const age = this.now() - this.#readAt;
    if (age > FRESH_MS) {
      this.#reading ??= this.read().finally(() => (this.#reading = null));
      if (age > STALE_MS) await this.#reading;
    }
    if (this.#addresses.size === 0) return null;
    const [, locale = "", ...parts] = pathname.split("/");
    if (!this.config.locales.includes(locale)) return null;
    // `/categories/lamps/page/2` follows `/categories/lamps`.
    for (let length = parts.length; length > 0; length -= 1) {
      const known = this.#addresses.get(parts.slice(0, length).join("/"));
      const to = known && (known[EVERY] ?? translationFor(known, locale));
      if (to) return `/${[locale, to, ...parts.slice(length)].join("/")}`;
    }
    return null;
  }

  /** Read the list. When the backend does not answer, the last one stays. */
  private async read(): Promise<void> {
    const { backendUrl, publishableKey: key } = this.source;
    try {
      const response = await fetch(`${backendUrl}/store/moduler/redirects`, {
        headers: { "x-publishable-api-key": typeof key === "string" ? key : key() },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });
      if (response.ok) {
        const { redirects } = (await response.json()) as { redirects: RawRedirect[] };
        this.#addresses = toAddresses(redirects);
      }
    } catch {
      // An old address is then a missing page, as it would be without redirects.
    } finally {
      this.#readAt = this.now();
    }
  }
}

/** @param redirects The list of the backend. @returns The new addresses by old one. */
function toAddresses(redirects: readonly RawRedirect[]): Addresses {
  const addresses = new Map<string, Record<string, string>>();
  const add = (locale: string, from: string, to: string) =>
    addresses.set(from, { ...addresses.get(from), [locale || EVERY]: to });
  for (const { kind, locale, from, to } of redirects) {
    if (kind === "PAGE") add(locale, from, to);
    if (kind === "CATEGORY") add(locale, `categories/${from}`, `categories/${to}`);
    if (kind === "PRODUCT") {
      add(locale, `products/${from}`, `products/${to}`);
      add(locale, `bundles/${from}`, `bundles/${to}`);
    }
  }
  return addresses;
}
