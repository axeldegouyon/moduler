import {
  CdnError,
  type ContentDeliveryNetwork,
  type ContextOf,
  defineServer,
  type OutdatedPages,
} from "@modulerjs/config";
import cloudflare from "./index.ts";

const API = "https://api.cloudflare.com/client/v4/zones";
const TIMEOUT_MS = 10_000;
/** What Cloudflare accepts in one request, on every plan. */
const MAX_PER_REQUEST = 100;

/** Empties the cache of Cloudflare, for the domain of the store only. */
export class CloudflareCdn implements ContentDeliveryNetwork {
  readonly #address: string;
  readonly #token: string;
  readonly #domain: string;
  readonly #http: typeof fetch;

  /** @param context The store and the account. @param http The HTTP client. */
  constructor(
    { config, settings, secrets }: ContextOf<typeof cloudflare>,
    http: typeof fetch = (input, init) => fetch(input, init),
  ) {
    this.#address = `${API}/${settings.zoneId}/purge_cache`;
    this.#token = secrets.apiToken!;
    this.#domain = config.identity.domain;
    this.#http = http;
  }

  /** @inheritdoc */
  async purge(pages: OutdatedPages | "all"): Promise<void> {
    for (const body of this.#requests(pages)) await this.#send(body);
  }

  /** @param pages What to forget. @returns The requests, because each one takes one kind of address. */
  #requests(pages: OutdatedPages | "all"): object[] {
    const everything = [{ hosts: [this.#domain] }];
    if (pages === "all") return everything;
    const { paths, prefixes } = pages;
    if (Math.max(paths.length, prefixes.length) > MAX_PER_REQUEST) return everything;
    return [
      { prefixes: prefixes.map((prefix) => `${this.#domain}${prefix}`) },
      { files: paths.map((path) => `https://${this.#domain}${path}`) },
    ].filter((body) => Object.values(body)[0]!.length > 0);
  }

  /** @param body A request. @throws {CdnError} If Cloudflare refuses it, or does not answer. */
  async #send(body: object): Promise<void> {
    let response: Response;
    try {
      response = await this.#http(this.#address, {
        method: "POST",
        headers: { authorization: `Bearer ${this.#token}`, "content-type": "application/json" },
        body: JSON.stringify(body),
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new CdnError("no answer", true);
    }
    const { ok, status } = response;
    if (!ok) throw new CdnError(`status ${status}`, status === 429 || status >= 500);
  }
}

export default defineServer(cloudflare, (context) => new CloudflareCdn(context));
