import { serverPurposesOf } from "./public-config.js";
import { paymentProviderId } from "@modulerjs/config";
import { revalidateTag } from "next/cache";
import { timingSafeEqual } from "node:crypto";
import { parseHandle, REFERRAL_COOKIE } from "../affiliates/referral.js";
import { TRAP_FIELD } from "../client/trap.js";
import { CONSENT_COOKIE, parseChoice } from "../consent/choice.js";
import {
  type Backend,
  BackendError,
  type BackendRequest,
  CATALOG_TAG,
  PAGES_TAG,
  SETTINGS_TAG,
} from "./backend.js";
import { CART_FIELDS, type RawCart, toCart } from "./cart.js";
import type { Catalog } from "./catalog.js";
import { CookieJar } from "./cookies.js";
import type { LiveConfig } from "./live-config.js";
import { FORWARDED_ROUTES, matchRoute } from "./routes.js";
import type { Account, Address, Cart, SavedAddress, SavedCard, Subscription } from "./types.js";

/** Largest body in bytes, unless the route says otherwise. */
const MAX_BODY = 100_000;
const REVALIDATE_HEADER = "x-moduler-revalidate";

type Body = Record<string, unknown>;

/** A request, once checked, with what its handler needs. */
interface Call {
  body: Body;
  query: URLSearchParams;
  params: Record<string, string>;
  locale: string;
  cookies: CookieJar;
  userAgent: string;
  backend: <T>(path: string, request?: BackendRequest) => Promise<T>;
}
type Handler = (call: Call) => Promise<unknown>;

export interface StoreApiOptions {
  config: Pick<LiveConfig, "base" | "read">;
  backend: Backend;
  catalog: Pick<Catalog, "regionId">;
  /** The secret the backend sends when the catalog, a page or a setting changes. */
  revalidateSecret?: string;
}

/**
 * Everything the browser asks the store. Sessions and the cart id stay in cookies that
 * scripts cannot read, and the backend is never called from the browser.
 */
export class StoreApi {
  readonly #handlers: Readonly<Record<string, Handler>>;

  /** @param options The store config, the backend and the catalog. */
  constructor(private readonly options: StoreApiOptions) {
    this.#handlers = {
      "GET cart": async (call) => ({
        ...(await this.readCart(call)),
        signed_in: call.cookies.get("customer") !== undefined,
      }),
      "POST cart/items": (call) => this.addItem(call),
      "POST cart/items/:id": (call) => this.changeItem(call),
      "POST cart/code": (call) => this.applyCode(call),
      "POST cart/resume": (call) => this.resumeCart(call),
      "POST checkout/details": (call) => this.saveDetails(call),
      "GET checkout/shipping": (call) => this.listShipping(call),
      "POST checkout/shipping": (call) => this.chooseShipping(call),
      "POST checkout/payment": (call) => this.startPayment(call),
      "POST checkout/complete": (call) => this.complete(call),
      "GET checkout/order": (call) => this.lastOrder(call),
      "POST sign-in/confirm": (call) => this.signIn(call, "customer"),
      "POST affiliate/sign-in/confirm": (call) => this.signIn(call, "affiliate"),
      "POST sign-out": async ({ cookies }) => {
        for (const key of ["customer", "affiliate", "cart", "order", "code"] as const) {
          cookies.set(key, null);
        }
      },
      "GET account": (call) => this.readAccount(call),
      "POST account/reorder": (call) => this.reorder(call),
      "POST events": (call) => this.recordEvent(call),
    };
  }

  /**
   * Answer a request of the browser.
   *
   * @param request The request; its address ends with one of the store's routes.
   * @returns The answer, as JSON.
   */
  readonly handle = async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    const path = url.pathname.replace(/^.*?\/api\/store\/?/, "").replace(/\/$/, "");
    if (request.method === "POST" && path === "revalidate") return this.revalidate(request, url);
    const { identity, locales, defaultLocale } = this.options.config.base;
    const cookies = new CookieJar(
      request.headers.get("cookie"),
      !identity.domain.startsWith("localhost"),
    );
    const own = matchRoute(this.#handlers, request.method, path);
    const forwarded = own ? null : matchRoute(FORWARDED_ROUTES, request.method, path);
    if (!own && !forwarded) return answer(404, { message: "Unknown route" });
    if (request.method !== "GET" && !isSameOrigin(request)) {
      return answer(403, { message: "Refused" });
    }
    try {
      const locale = url.searchParams.get("locale") ?? "";
      url.searchParams.delete("locale");
      // The proxy in front of the store writes the visitor's address last.
      const ip = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
      const call: Call = {
        body: await readBody(request, forwarded?.route.maxBody),
        query: url.searchParams,
        params: (own ?? forwarded)!.params,
        locale: locales.includes(locale) ? locale : defaultLocale,
        cookies,
        userAgent: request.headers.get("user-agent")?.slice(0, 512) ?? "",
        backend: (to, options) => this.options.backend.call(to, { ...options, ip }),
      };
      const result = own ? await own.route(call) : await this.forward(call, forwarded!.route);
      return answer(result ? 200 : 204, result, cookies);
    } catch (error) {
      if (!(error instanceof BackendError)) {
        console.error(`${request.method} /api/store/${path} failed`, error);
        return answer(500, { message: "Unexpected error" });
      }
      return answer(error.status, { message: error.message }, cookies);
    }
  };

  /** Pass a request on to the backend, as the route describes. */
  private async forward(
    { body, query, params, cookies, backend }: Call,
    route: (typeof FORWARDED_ROUTES)[string],
  ): Promise<unknown> {
    const { [TRAP_FIELD]: trap, ...rest } = body;
    // A robot is told that it worked, so that it does not try something else.
    if (route.form && trap) return undefined;
    const token = route.session && this.sessionOf(cookies, route.session);
    const cartId = cookies.get("cart");
    if (route.withCart && !cartId) throw new BackendError(404, "No cart");
    const path = route.to.replace(/:(\w+)/g, (_match, name: string) => params[name]!);
    const result = await this.withSession(cookies, route.session, () =>
      backend<unknown>(path, {
        method: route.method,
        ...(route.method === "POST" && {
          body: { ...rest, ...(route.withCart && { cart_id: cartId }) },
        }),
        ...(route.method === "GET" && { query: toQuery(query) }),
        token,
      }),
    );
    return typeof result === "object" ? result : undefined;
  }

  /** The current cart, moved to the market of the page when it was opened in another one. */
  private async readCart(call: Call): Promise<{ cart: Cart | null }> {
    const raw = await this.currentCart(call);
    if (!raw) return { cart: null };
    const regionId = await this.options.catalog.regionId(call.locale);
    if (raw.region_id === regionId) return { cart: await this.view(raw) };
    return { cart: await this.updateCart(call, raw.id, { region_id: regionId }) };
  }

  /** Add a product, creating the cart when there is none. */
  private async addItem(call: Call): Promise<{ cart: Cart }> {
    const { body, cookies, backend } = call;
    const { interval_days, variant_id, quantity } = body;
    const cart = (await this.currentCart(call)) ?? (await this.createCart(call));
    if (interval_days) {
      await this.withSession(cookies, "customer", () =>
        backend("/store/moduler/subscriptions/items", {
          method: "POST",
          token: this.sessionOf(cookies, "customer"),
          body: { cart_id: cart.id, variant_id, quantity, interval_days },
        }),
      );
    } else {
      await backend(`/store/carts/${cart.id}/line-items`, {
        method: "POST",
        body: { variant_id, quantity },
      });
    }
    await this.attribute(call, cart.id);
    await this.applyWaitingCode(call, cart.id);
    return { cart: await this.view((await this.fetchCart(call, cart.id))!) };
  }

  /** Change the quantity of an item; zero removes it. */
  private async changeItem(call: Call): Promise<{ cart: Cart }> {
    const id = this.cartId(call);
    const quantity = Number(call.body.quantity);
    const path = `/store/carts/${id}/line-items/${call.params.id}`;
    if (quantity > 0) await call.backend(path, { method: "POST", body: { quantity } });
    else await call.backend(path, { method: "DELETE" });
    return { cart: await this.view((await this.fetchCart(call, id))!) };
  }

  /** Apply a code, or remove it when it is empty; without a product yet, it waits for one. */
  private async applyCode(call: Call): Promise<{ cart: Cart | null; reason: string | null }> {
    const { code } = call.body;
    const current = await this.currentCart(call);
    if (!current?.items?.length) {
      call.cookies.set("code", typeof code === "string" && code ? code.slice(0, 64) : null);
      return { cart: current && (await this.view(current)), reason: null };
    }
    call.cookies.set("code", null);
    const reason = await this.sendCode(call, current.id, code);
    return { cart: await this.view((await this.fetchCart(call, current.id))!), reason };
  }

  /** Apply the code that waited for a first product; one that does not suit it keeps waiting. */
  private async applyWaitingCode(call: Call, cartId: string): Promise<void> {
    const code = call.cookies.get("code");
    if (!code) return;
    const reason = await this.sendCode(call, cartId, code).catch(() => "FAILED");
    if (reason !== "NOT_APPLICABLE" && reason !== "FAILED") call.cookies.set("code", null);
  }

  /** @returns Why the backend refuses the code, or null when it applies. */
  private async sendCode(call: Call, cartId: string, code: unknown): Promise<string | null> {
    const { reason } = await call.backend<{ reason: string | null }>("/store/moduler/cart-code", {
      method: "POST",
      body: { cart_id: cartId, code },
    });
    return reason;
  }

  /** Open the cart of a reminder email. */
  private async resumeCart(call: Call): Promise<{ cart: Cart | null }> {
    const { cart_id } = await call.backend<{ cart_id: string }>("/store/moduler/cart-resume", {
      method: "POST",
      body: { token: call.body.token },
    });
    call.cookies.set("cart", cart_id);
    return this.readCart(call);
  }

  /** Save who orders and where the parcel goes. */
  private async saveDetails(call: Call): Promise<{ cart: Cart }> {
    const id = this.cartId(call);
    const { email, address } = call.body as { email: string; address: Address };
    const choice = await this.choiceOf(call.cookies);
    const raw = await this.currentCart(call);
    const cart = await this.updateCart(call, id, {
      email,
      shipping_address: address,
      billing_address: address,
      metadata: {
        ...raw?.metadata,
        ...(choice && { moduler_subject_id: choice.subjectId }),
        // Meta needs the browser of a purchase; it is kept only with marketing consent.
        moduler_user_agent: choice?.marketing ? call.userAgent : null,
      },
    });
    return { cart };
  }

  /** List the ways to ship the cart. */
  private listShipping(call: Call): Promise<unknown> {
    return call.backend(`/store/moduler/carts/${this.cartId(call)}/shipping`);
  }

  /** Choose how the cart is shipped. */
  private async chooseShipping(call: Call): Promise<{ cart: Cart }> {
    const id = this.cartId(call);
    await call.backend(`/store/carts/${id}/shipping-methods`, {
      method: "POST",
      body: { option_id: call.body.option_id },
    });
    return { cart: await this.view((await this.fetchCart(call, id))!) };
  }

  /** Open a payment with a provider, for the current total of the cart. */
  private async startPayment(call: Call): Promise<unknown> {
    const id = this.cartId(call);
    const { provider, save_card } = call.body as { provider: string; save_card?: boolean };
    const provider_id = paymentProviderId(provider);
    const token = call.cookies.get("customer");
    const { payment_collection } = await call.backend<{ payment_collection: { id: string } }>(
      "/store/payment-collections",
      { method: "POST", body: { cart_id: id }, token },
    );
    const opened = await call.backend<{
      payment_collection: {
        currency_code: string;
        payment_sessions: { provider_id: string; amount: number; data: Body }[];
      };
    }>(`/store/payment-collections/${payment_collection.id}/payment-sessions`, {
      method: "POST",
      token,
      body: {
        provider_id,
        // Only a signed-in customer has somewhere to keep a card.
        ...(save_card && token && { data: { setup_future_usage: "off_session" } }),
      },
    });
    const { currency_code, payment_sessions } = opened.payment_collection;
    const session = payment_sessions.find((candidate) => candidate.provider_id === provider_id)!;
    const { id: reference, client_secret } = session.data;
    return {
      session: {
        provider_id,
        amount: session.amount,
        currency: currency_code,
        data: { id: reference, client_secret },
      },
    };
  }

  /** Turn the paid cart into an order. Asking again gives the same order. */
  private async complete(call: Call): Promise<unknown> {
    const id = call.cookies.get("cart");
    if (!id) return { ...((await this.lastOrder(call)) as object), first: false };
    const result = await call.backend<{ type: "order" | "cart"; error?: { message: string } }>(
      `/store/carts/${id}/complete`,
      { method: "POST", token: call.cookies.get("customer") },
    );
    if (result.type === "cart") return { order: null, first: false };
    call.cookies.set("cart", null);
    call.cookies.set("order", id);
    return { ...((await this.lastOrder(call)) as object), first: true };
  }

  /** The order just placed from this browser. */
  private async lastOrder({ cookies, backend }: Call): Promise<unknown> {
    const id = cookies.get("order");
    return id ? backend(`/store/moduler/carts/${id}/order`) : { order: null };
  }

  /** Open a session from the link of an email. */
  private async signIn(call: Call, actor: "customer" | "affiliate"): Promise<unknown> {
    const path = actor === "customer" ? "sign-in" : "affiliate-portal/sign-in";
    const { token } = await call.backend<{ token: string }>(`/store/moduler/${path}/confirm`, {
      method: "POST",
      body: { token: call.body.token },
    });
    call.cookies.set(actor, token);
    const cartId = actor === "customer" && call.cookies.get("cart");
    if (cartId) {
      // The cart keeps its content; a cart that is gone must not stop the sign-in.
      await call
        .backend(`/store/carts/${cartId}/customer`, { method: "POST", token })
        .catch(() => call.cookies.set("cart", null));
    }
    return { signed_in: true };
  }

  /** Everything the account page shows. */
  private async readAccount(call: Call): Promise<{ account: Account | null }> {
    const token = call.cookies.get("customer");
    if (!token) return { account: null };
    const { flags, payments } = await this.options.config.read();
    try {
      const [{ customer }, { orders }, cards, subscriptions] = await Promise.all([
        call.backend<{
          customer: {
            email: string;
            first_name: string | null;
            last_name: string | null;
            addresses: SavedAddress[];
          };
        }>("/store/customers/me", { token, query: { fields: "*addresses" } }),
        call.backend<{ orders: RawOrder[] }>("/store/orders", {
          token,
          query: {
            fields: "id,display_id,status,created_at,total,credit_line_total,currency_code,*items",
            order: "-created_at",
            limit: 50,
          },
        }),
        payments.stripe
          ? call.backend<{ cards: SavedCard[] }>("/store/moduler/cards", { token })
          : { cards: [] },
        flags.subscriptions
          ? call.backend<{ subscriptions: Subscription[] }>("/store/moduler/subscriptions", {
              token,
            })
          : { subscriptions: [] },
      ]);
      return {
        account: {
          email: customer.email,
          first_name: customer.first_name,
          last_name: customer.last_name,
          addresses: customer.addresses,
          orders: orders.map((order) => ({
            id: order.id,
            number: order.display_id,
            created_at: order.created_at,
            is_cancelled: order.status === "canceled",
            // A cancellation is a credit that brings Medusa's total to zero.
            total: order.total + (order.credit_line_total ?? 0),
            currency: order.currency_code,
            items: order.items.map((item) => ({
              title: item.product_title,
              quantity: item.quantity,
              variant_id: item.variant_id,
            })),
          })),
          ...cards,
          ...subscriptions,
        },
      };
    } catch (error) {
      if (!(error instanceof BackendError) || error.status !== 401) throw error;
      call.cookies.set("customer", null);
      return { account: null };
    }
  }

  /** Put the products of a past order in the cart. */
  private async reorder(call: Call): Promise<unknown> {
    const { account } = await this.readAccount(call);
    const order = account?.orders.find((candidate) => candidate.id === call.body.order_id);
    if (!order) throw new BackendError(404, "Unknown order");
    const cart = (await this.currentCart(call)) ?? (await this.createCart(call));
    let missing = 0;
    for (const { variant_id, quantity } of order.items) {
      try {
        if (!variant_id) throw new BackendError(404, "No longer sold");
        await call.backend(`/store/carts/${cart.id}/line-items`, {
          method: "POST",
          body: { variant_id, quantity },
        });
      } catch {
        // What is no longer sold or in stock must not stop the rest.
        missing += 1;
      }
    }
    return { cart: await this.view((await this.fetchCart(call, cart.id))!), missing };
  }

  /** Record a browsing event, only if the visitor accepted a tool that uses it. */
  private async recordEvent({ body, cookies, backend, userAgent }: Call): Promise<unknown> {
    const choice = await this.choiceOf(cookies);
    const isUsed = serverPurposesOf(await this.options.config.read()).some(
      (purpose) => choice?.[purpose],
    );
    if (!choice || !isUsed) return undefined;
    await backend("/store/moduler/events", {
      method: "POST",
      body: {
        event_id: body.event_id,
        name: body.name,
        properties: body.properties,
        subject_id: choice.subjectId,
        ...(choice.marketing && { user_agent: userAgent }),
      },
    });
    return undefined;
  }

  /** Expire what shows the catalog, the pages of the admin or the settings, at the request of the backend. */
  private revalidate(request: Request, url: URL): Response {
    const expected = Buffer.from(this.options.revalidateSecret ?? "");
    const given = Buffer.from(request.headers.get(REVALIDATE_HEADER) ?? "");
    if (!expected.length || expected.length !== given.length || !timingSafeEqual(expected, given)) {
      return answer(401, { message: "Refused" });
    }
    const what = url.searchParams.get("what");
    if (what === "pages") {
      // A page can be a legal text, and its author opens it as soon as it is saved.
      revalidateTag(PAGES_TAG, { expire: 0 });
    } else if (what === "settings") {
      // A setting is a promise to the customer, or a feature that stops: nobody may read the old
      // one again. What the backend says about a product also depends on it.
      for (const tag of [SETTINGS_TAG, CATALOG_TAG]) revalidateTag(tag, { expire: 0 });
    } else {
      // The catalog is refreshed behind the next visit.
      revalidateTag(CATALOG_TAG, "max");
    }
    return answer(204);
  }

  /** Credit the cart to the affiliate whose link was followed; the backend checks the consent. */
  private async attribute({ cookies, backend }: Call, cartId: string): Promise<void> {
    const handle = parseHandle(cookies.read(REFERRAL_COOKIE));
    const choice = await this.choiceOf(cookies);
    if (!handle || !choice?.marketing) return;
    await backend("/store/moduler/attribution", {
      method: "POST",
      body: { cart_id: cartId, handle, subject_id: choice.subjectId },
    }).catch(() => undefined);
  }

  /** @returns The visitor's privacy choice, if they made one. */
  private async choiceOf(cookies: CookieJar) {
    const { consent } = await this.options.config.read();
    return parseChoice(cookies.read(CONSENT_COOKIE), consent.validDays);
  }

  /** @returns The id of the current cart. @throws {BackendError} If there is none. */
  private cartId({ cookies }: Call): string {
    const id = cookies.get("cart");
    if (!id) throw new BackendError(404, "No cart");
    return id;
  }

  /** @returns The open cart of this browser, or null. */
  private async currentCart(call: Call): Promise<RawCart | null> {
    const id = call.cookies.get("cart");
    const cart = id ? await this.fetchCart(call, id) : null;
    if (id && (!cart || cart.completed_at)) call.cookies.set("cart", null);
    return cart?.completed_at ? null : cart;
  }

  /** @returns The cart, or null when it does not exist. */
  private async fetchCart({ backend }: Call, id: string): Promise<RawCart | null> {
    try {
      const { cart } = await backend<{ cart: RawCart }>(`/store/carts/${id}`, {
        query: { fields: CART_FIELDS },
      });
      return cart;
    } catch (error) {
      if (error instanceof BackendError && error.status === 404) return null;
      throw error;
    }
  }

  /** Create a cart in the market of the page. */
  private async createCart(call: Call): Promise<RawCart> {
    const choice = await this.choiceOf(call.cookies);
    const { cart } = await call.backend<{ cart: RawCart }>("/store/carts", {
      method: "POST",
      token: call.cookies.get("customer"),
      query: { fields: CART_FIELDS },
      body: {
        region_id: await this.options.catalog.regionId(call.locale),
        locale: call.locale,
        ...(choice && { metadata: { moduler_subject_id: choice.subjectId } }),
      },
    });
    call.cookies.set("cart", cart.id);
    return cart;
  }

  /** Change the cart itself, and its language with it. */
  private async updateCart(call: Call, id: string, body: Body): Promise<Cart> {
    const { cart } = await call.backend<{ cart: RawCart }>(`/store/carts/${id}`, {
      method: "POST",
      query: { fields: CART_FIELDS },
      body: { ...body, locale: call.locale },
    });
    return this.view(cart);
  }

  /** @param cart A raw cart. @returns What the pages show. */
  private async view(cart: RawCart): Promise<Cart> {
    const { shipping } = await this.options.config.read();
    return toCart(cart, shipping.freeOver as Record<string, number>);
  }

  /** @returns The session's token. @throws {BackendError} If nobody is signed in. */
  private sessionOf(cookies: CookieJar, key: "customer" | "affiliate"): string {
    const token = cookies.get(key);
    if (!token) throw new BackendError(401, "Sign in first");
    return token;
  }

  /** Forget a session that the backend no longer accepts. */
  private async withSession<T>(
    cookies: CookieJar,
    key: "customer" | "affiliate" | undefined,
    action: () => Promise<T>,
  ): Promise<T> {
    try {
      return await action();
    } catch (error) {
      if (key && error instanceof BackendError && error.status === 401) cookies.set(key, null);
      throw error;
    }
  }
}

interface RawOrder {
  id: string;
  display_id: number;
  status: string;
  created_at: string;
  total: number;
  credit_line_total?: number;
  currency_code: string;
  items: { product_title: string; quantity: number; variant_id: string | null }[];
}

/** @param request A request that changes something. @returns Whether it comes from the store's pages. */
function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (origin) return URL.canParse(origin) && new URL(origin).host === host;
  return request.headers.get("sec-fetch-site") !== "cross-site";
}

/**
 * Read the JSON body of a request.
 *
 * @param request The request.
 * @param limit The largest size accepted, in bytes.
 * @returns The body, empty when there is none.
 * @throws {BackendError} If it is too large or not a JSON object.
 */
async function readBody(request: Request, limit = MAX_BODY): Promise<Body> {
  if (request.method !== "POST" || !request.body) return {};
  const tooLarge = new BackendError(413, "Too large");
  if (Number(request.headers.get("content-length") ?? 0) > limit) throw tooLarge;
  const parts: Uint8Array[] = [];
  let size = 0;
  // The header may be missing or wrong, so what arrives is counted too.
  for await (const part of request.body as unknown as AsyncIterable<Uint8Array>) {
    size += part.byteLength;
    if (size > limit) throw tooLarge;
    parts.push(part);
  }
  const text = Buffer.concat(parts).toString("utf8");
  if (!text) return {};
  try {
    const body: unknown = JSON.parse(text);
    if (body && typeof body === "object" && !Array.isArray(body)) return body as Body;
  } catch {
    // Refused below, like any other body that is not an object.
  }
  throw new BackendError(400, "Invalid request");
}

/** @param query The address's parameters. @returns Them; one given several times is a list. */
function toQuery(query: URLSearchParams): Record<string, string | string[]> {
  return Object.fromEntries(
    [...new Set(query.keys())].map((key) => {
      const values = query.getAll(key);
      return [key, values.length > 1 ? values : values[0]!];
    }),
  );
}

/** @param status The status. @param body The answer. @param cookies The cookies to set. @returns The response. */
function answer(status: number, body?: unknown, cookies?: CookieJar): Response {
  const headers = new Headers({ "cache-control": "no-store" });
  cookies?.writeTo(headers);
  if (status === 204) return new Response(null, { status, headers });
  headers.set("content-type", "application/json");
  return new Response(JSON.stringify(body), { status, headers });
}
