// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { liveConfig } from "../testing/fixtures.js";
import { StoreApi } from "./api.js";
import { type Backend, BackendError, type BackendRequest } from "./backend.js";

const revalidateTag = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ revalidateTag }));

const RAW_CART = {
  id: "cart_1",
  currency_code: "eur",
  region_id: "reg_en",
  completed_at: null,
  metadata: { kept: true },
  items: [],
  item_total: 0,
  total: 0,
};
const CHOICE = {
  subjectId: "b7f3c9c0-8f0e-4b57-9a56-0d8f2f3a1c11",
  analytics: false,
  marketing: true,
  policyVersion: "1",
  at: Date.now(),
};

type Answer = unknown | ((request: BackendRequest) => unknown);

let answers: Record<string, Answer>;
let calls: { route: string; request: BackendRequest }[];

const backend = {
  call: async (path: string, request: BackendRequest = {}) => {
    const route = `${request.method ?? "GET"} ${path}`;
    calls.push({ route, request });
    const answer = answers[route];
    const result = typeof answer === "function" ? answer(request) : answer;
    if (result instanceof Error) throw result;
    return result;
  },
} as Backend;
const api = new StoreApi({
  config: liveConfig(),
  backend,
  catalog: { regionId: async (locale) => `reg_${locale}` },
  revalidateSecret: "a-secret",
});

/** Send a request as the browser does. */
function send(
  route: string,
  options: { body?: unknown; cookies?: Record<string, string>; headers?: HeadersInit } = {},
) {
  const [method, path] = route.split(" ") as [string, string];
  const { body, cookies = {}, headers } = options;
  return api.handle(
    new Request(`http://localhost:3000/api/store/${path}`, {
      method,
      headers: {
        host: "localhost:3000",
        origin: "http://localhost:3000",
        "user-agent": "Browser",
        "x-forwarded-for": "6.6.6.6, 1.2.3.4",
        cookie: Object.entries(cookies)
          .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
          .join("; "),
        ...headers,
      },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}
const routes = () => calls.map((call) => call.route);
const sent = (route: string) => calls.find((call) => call.route === route)?.request.body;

beforeEach(() => {
  calls = [];
  answers = {
    "GET /store/carts/cart_1": { cart: RAW_CART },
    "POST /store/carts/cart_1": { cart: RAW_CART },
    "POST /store/carts": { cart: RAW_CART },
    "GET /store/moduler/carts/cart_1/order": { order: { id: "order_1" } },
  };
});

describe("the door", () => {
  it("refuses routes that are not listed", async () => {
    expect((await send("GET products")).status).toBe(404);
    expect((await send("GET ../admin/orders")).status).toBe(404);
    expect(calls).toEqual([]);
  });

  it("refuses changes that come from another site", async () => {
    const attack = { origin: "https://evil.test" };
    expect((await send("POST sign-out", { headers: attack })).status).toBe(403);
    expect((await send("POST sign-out", { headers: { origin: "null" } })).status).toBe(403);
    expect(
      (await send("POST sign-out", { headers: { origin: "", "sec-fetch-site": "cross-site" } }))
        .status,
    ).toBe(403);
  });

  it("refuses a body that is not an object", async () => {
    expect((await send("POST cart/items", { body: "[1]" })).status).toBe(400);
    expect((await send("POST cart/items", { body: "{" })).status).toBe(400);
  });

  it("refuses a body that is too large, whatever its size is said to be", async () => {
    const body = { text: "x".repeat(200_000) };
    expect((await send("POST contacts", { body })).status).toBe(413);
    expect(calls).toEqual([]);
    // Reviews carry photos.
    expect((await send("POST reviews", { body })).status).toBe(204);
  });

  it("hides internal errors", async () => {
    answers["GET /store/carts/cart_1"] = new Error("password=1234");
    const response = await send("GET cart", { cookies: { moduler_cart: "cart_1" } });
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("1234");
  });

  it("gives the backend the address the proxy saw, not the one the visitor claims", async () => {
    await send("POST consent", { body: {} });
    expect(calls[0]!.request.ip).toBe("1.2.3.4");
  });

  it("answers a robot that fills the hidden field without telling the backend", async () => {
    const response = await send("POST contacts", { body: { email: "a@b.c", website: "x" } });
    expect(response.status).toBe(204);
    expect(calls).toEqual([]);
  });

  it("asks for a session where one is needed, and forgets one that ended", async () => {
    expect((await send("DELETE cards/pm_1")).status).toBe(401);
    expect(calls).toEqual([]);
    answers["DELETE /store/moduler/cards/pm_1"] = new BackendError(401, "Unauthorized");
    const response = await send("DELETE cards/pm_1", { cookies: { moduler_customer: "old" } });
    expect(response.status).toBe(401);
    expect(response.headers.getSetCookie()[0]).toMatch(/^moduler_customer=; .*Max-Age=0/);
  });
});

describe("the cart", () => {
  it("is empty for a new visitor", async () => {
    expect(await (await send("GET cart")).json()).toEqual({ cart: null, signed_in: false });
  });

  it("is created with the first product, in the market of the page", async () => {
    const response = await send("POST cart/items?locale=fr-BE", {
      body: { variant_id: "variant_1", quantity: 2 },
    });
    expect(response.status).toBe(200);
    expect(sent("POST /store/carts")).toEqual({ region_id: "reg_fr-BE", locale: "fr-BE" });
    expect(sent("POST /store/carts/cart_1/line-items")).toEqual({
      variant_id: "variant_1",
      quantity: 2,
    });
    expect(response.headers.getSetCookie()[0]).toMatch(/^moduler_cart=cart_1; .*HttpOnly/);
  });

  it("follows the visitor to another market", async () => {
    await send("GET cart?locale=fr", { cookies: { moduler_cart: "cart_1" } });
    expect(sent("POST /store/carts/cart_1")).toEqual({ region_id: "reg_fr", locale: "fr" });
  });

  it("is forgotten once it is an order", async () => {
    answers["GET /store/carts/cart_1"] = { cart: { ...RAW_CART, completed_at: "2026-01-01" } };
    const response = await send("GET cart", { cookies: { moduler_cart: "cart_1" } });
    expect(await response.json()).toMatchObject({ cart: null });
    expect(response.headers.getSetCookie()[0]).toContain("Max-Age=0");
  });

  it("needs a customer for a subscription", async () => {
    const body = { variant_id: "variant_1", quantity: 1, interval_days: 30 };
    expect((await send("POST cart/items", { body })).status).toBe(401);
    await send("POST cart/items", { body, cookies: { moduler_customer: "token" } });
    expect(calls.at(-2)).toMatchObject({
      route: "POST /store/moduler/subscriptions/items",
      request: { token: "token", body: { cart_id: "cart_1", interval_days: 30 } },
    });
  });

  it("is credited to an affiliate only with marketing consent", async () => {
    const body = { variant_id: "variant_1", quantity: 1 };
    const cookies = { moduler_ref: "anna", moduler_consent: JSON.stringify(CHOICE) };
    await send("POST cart/items", {
      body,
      cookies: { ...cookies, moduler_consent: JSON.stringify({ ...CHOICE, marketing: false }) },
    });
    expect(routes()).not.toContain("POST /store/moduler/attribution");
    await send("POST cart/items", { body, cookies });
    expect(sent("POST /store/moduler/attribution")).toEqual({
      cart_id: "cart_1",
      handle: "anna",
      subject_id: CHOICE.subjectId,
    });
  });

  it("removes an item at zero", async () => {
    await send("POST cart/items/item_1", {
      body: { quantity: 0 },
      cookies: { moduler_cart: "cart_1" },
    });
    expect(routes()[0]).toBe("DELETE /store/carts/cart_1/line-items/item_1");
  });
});

describe("the checkout", () => {
  const cookies = { moduler_cart: "cart_1" };

  it("keeps the browser's name only with marketing consent", async () => {
    const body = { email: "a@b.c", address: { city: "Lyon" } };
    await send("POST checkout/details", { body, cookies });
    expect(sent("POST /store/carts/cart_1")!.metadata).toEqual({
      kept: true,
      moduler_user_agent: null,
    });
    calls = [];
    await send("POST checkout/details", {
      body,
      cookies: { ...cookies, moduler_consent: JSON.stringify(CHOICE) },
    });
    expect(sent("POST /store/carts/cart_1")!.metadata).toEqual({
      kept: true,
      moduler_subject_id: CHOICE.subjectId,
      moduler_user_agent: "Browser",
    });
  });

  it("shows the browser only what the payment script needs", async () => {
    answers["POST /store/payment-collections"] = { payment_collection: { id: "pay_col_1" } };
    answers["POST /store/payment-collections/pay_col_1/payment-sessions"] = {
      payment_collection: {
        currency_code: "eur",
        payment_sessions: [
          {
            provider_id: "pp_stripe_stripe",
            amount: 20,
            data: { id: "pi_1", client_secret: "cs", customer: "cus_1", metadata: {} },
          },
        ],
      },
    };
    const response = await send("POST checkout/payment", {
      cookies,
      body: { provider: "stripe", save_card: true },
    });
    expect(await response.json()).toEqual({
      session: {
        provider_id: "pp_stripe_stripe",
        amount: 20,
        currency: "eur",
        data: { id: "pi_1", client_secret: "cs" },
      },
    });
    // A guest has nowhere to keep a card.
    expect(calls.at(-1)!.request.body).toEqual({ provider_id: "pp_stripe_stripe" });
  });

  it("reports a purchase once, even when the page asks again", async () => {
    answers["POST /store/carts/cart_1/complete"] = { type: "order" };
    const first = await send("POST checkout/complete", { cookies });
    expect(await first.json()).toEqual({ order: { id: "order_1" }, first: true });
    const again = await send("POST checkout/complete", { cookies: { moduler_order: "cart_1" } });
    expect(await again.json()).toEqual({ order: { id: "order_1" }, first: false });
  });

  it("keeps the cart when the payment is refused", async () => {
    answers["POST /store/carts/cart_1/complete"] = { type: "cart", error: { message: "No" } };
    const response = await send("POST checkout/complete", { cookies });
    expect(await response.json()).toEqual({ order: null, first: false });
    expect(response.headers.getSetCookie()).toEqual([]);
  });
});

describe("sessions", () => {
  it("keeps the token out of the answer and gives the cart to the customer", async () => {
    answers["POST /store/moduler/sign-in/confirm"] = { token: "jwt" };
    const response = await send("POST sign-in/confirm", {
      body: { token: "link" },
      cookies: { moduler_cart: "cart_1" },
    });
    expect(await response.text()).not.toContain("jwt");
    expect(response.headers.getSetCookie()[0]).toMatch(/^moduler_customer=jwt; .*HttpOnly/);
    expect(routes()).toContain("POST /store/carts/cart_1/customer");
  });

  it("signs out of everything", async () => {
    const response = await send("POST sign-out");
    expect(response.headers.getSetCookie()).toHaveLength(5);
  });

  it("answers no account when the session ended", async () => {
    answers["GET /store/customers/me"] = new BackendError(401, "Unauthorized");
    answers["GET /store/orders"] = { orders: [] };
    const response = await send("GET account", { cookies: { moduler_customer: "old" } });
    expect(await response.json()).toEqual({ account: null });
  });
});

describe("events", () => {
  it("records browsing only with marketing consent", async () => {
    const body = { event_id: "e", name: "product.viewed", properties: { product_id: "p" } };
    await send("POST events", { body });
    expect(calls).toEqual([]);
    await send("POST events", {
      body: { ...body, subject_id: "forged" },
      cookies: { moduler_consent: JSON.stringify(CHOICE) },
    });
    expect(sent("POST /store/moduler/events")).toEqual({
      ...body,
      subject_id: CHOICE.subjectId,
      user_agent: "Browser",
    });
  });
});

describe("revalidation", () => {
  it("needs the secret", async () => {
    const attempt = (secret?: string, query = "") =>
      send(`POST revalidate${query}`, {
        headers: { origin: "", ...(secret && { "x-moduler-revalidate": secret }) },
      });
    expect((await attempt()).status).toBe(401);
    expect((await attempt("a-guess!")).status).toBe(401);
    expect(revalidateTag).not.toHaveBeenCalled();
    expect((await attempt("a-secret")).status).toBe(204);
    expect(revalidateTag).toHaveBeenLastCalledWith("catalog", "max");
    expect((await attempt("a-secret", "?what=pages")).status).toBe(204);
    expect(revalidateTag).toHaveBeenLastCalledWith("pages", { expire: 0 });
    expect((await attempt("a-secret", "?what=settings")).status).toBe(204);
    expect(revalidateTag).toHaveBeenCalledWith("settings", { expire: 0 });
    expect(revalidateTag).toHaveBeenLastCalledWith("catalog", { expire: 0 });
  });
});

describe("a code", () => {
  const cookies = { moduler_cart: "cart_1" };
  const item = { variant_id: "variant_1", quantity: 1 };
  beforeEach(() => {
    answers["POST /store/carts/cart_1/line-items"] = {};
    answers["POST /store/moduler/cart-code"] = { reason: null };
  });

  it("waits for a first product, then applies and is forgotten", async () => {
    const asked = await send("POST cart/code", { body: { code: "ANNA" } });
    expect(await asked.json()).toEqual({ cart: null, reason: null });
    expect(asked.headers.get("set-cookie")).toMatch(/moduler_code=ANNA;.*HttpOnly/);
    expect(calls).toEqual([]);
    const added = await send("POST cart/items", {
      body: item,
      cookies: { ...cookies, moduler_code: "ANNA" },
    });
    expect(sent("POST /store/moduler/cart-code")).toEqual({ cart_id: "cart_1", code: "ANNA" });
    expect(added.headers.get("set-cookie")).toContain("moduler_code=; Path=/; Max-Age=0");
  });

  it("never stops a product from being added, and waits for one that suits it", async () => {
    const waiting = { body: item, cookies: { ...cookies, moduler_code: "ANNA" } };
    answers["POST /store/moduler/cart-code"] = { reason: "NOT_APPLICABLE" };
    expect((await send("POST cart/items", waiting)).headers.get("set-cookie")).toBeNull();
    answers["POST /store/moduler/cart-code"] = new BackendError(500, "Down");
    expect((await send("POST cart/items", waiting)).status).toBe(200);
  });
});
