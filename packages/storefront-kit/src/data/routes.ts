import type { CookieKey } from "./cookies.js";

/** A route of the browser that maps straight to one of the backend. */
export interface ForwardedRoute {
  method: "GET" | "POST" | "DELETE";
  /** The backend's route; `:name` parts come from the browser's route. */
  to: string;
  /** Whose session is needed. */
  session?: Extract<CookieKey, "customer" | "affiliate">;
  /** A public form, protected from robots. */
  form?: boolean;
  /** The cart id is added to the body, from its cookie. */
  withCart?: boolean;
  /** Largest body in bytes, when the usual limit is too small. */
  maxBody?: number;
}

/** The photos of an order's reviews, encoded as text. */
const PHOTOS_BODY = 60_000_000;

const post = (to: string, options: Partial<ForwardedRoute> = {}): ForwardedRoute => ({
  method: "POST",
  to: `/store/moduler/${to}`,
  ...options,
});
const customer = { session: "customer" } as const;

/** Everything else is refused, so the backend's other routes stay out of reach. */
export const FORWARDED_ROUTES: Readonly<Record<string, ForwardedRoute>> = {
  "GET delivery-estimate": { method: "GET", to: "/store/moduler/delivery-estimate" },
  "GET products/:id/reviews": { method: "GET", to: "/store/moduler/products/:id/reviews" },
  "GET affiliates/:handle": { method: "GET", to: "/store/moduler/affiliates/:handle" },
  "POST consent": post("consent"),
  "POST contacts": post("contacts", { form: true }),
  "POST contact-messages": post("contact-messages", { form: true }),
  "POST order-status": post("order-status"),
  "POST order-status/documents": post("order-status/documents"),
  "POST withdrawals": post("withdrawals"),
  "POST withdrawals/lookup": post("withdrawals/lookup"),
  "POST reviews": post("reviews", { maxBody: PHOTOS_BODY }),
  "POST reviews/lookup": post("reviews/lookup"),
  "POST privacy-requests": post("privacy-requests", { form: true }),
  "POST privacy-requests/confirm": post("privacy-requests/confirm"),
  "POST sign-in": post("sign-in", { form: true }),
  "POST affiliate/sign-in": post("affiliate-portal/sign-in", { form: true }),
  "GET affiliate": {
    method: "GET",
    to: "/store/moduler/affiliate-portal/me",
    session: "affiliate",
  },
  "POST affiliate/payout-method": post("affiliate-portal/payout-method", { session: "affiliate" }),
  "DELETE cards/:id": { method: "DELETE", to: "/store/moduler/cards/:id", ...customer },
  "POST account/addresses": { method: "POST", to: "/store/customers/me/addresses", ...customer },
  "POST account/addresses/:id": {
    method: "POST",
    to: "/store/customers/me/addresses/:id",
    ...customer,
  },
  "DELETE account/addresses/:id": {
    method: "DELETE",
    to: "/store/customers/me/addresses/:id",
    ...customer,
  },
  "POST one-click": post("one-click", customer),
  "POST one-click/:id/pay": post("one-click/:id/pay", customer),
  "POST subscriptions/link": post("subscriptions/link"),
  "POST subscriptions/:id": post("subscriptions/:id", customer),
  "POST subscriptions/:id/:action": post("subscriptions/:id/:action", customer),
  "POST checkout/agreement": post("subscriptions/agreement", { ...customer, withCart: true }),
};

export interface RouteMatch<T> {
  route: T;
  params: Record<string, string>;
}

/**
 * Find the route of a request. A route without parameters wins over one with.
 *
 * @param routes The routes, by `METHOD path`.
 * @param method The request's method.
 * @param path The request's path, without slashes at its ends.
 * @returns The route and its parameters, or null.
 */
export function matchRoute<T>(
  routes: Readonly<Record<string, T>>,
  method: string,
  path: string,
): RouteMatch<T> | null {
  const exact = routes[`${method} ${path}`];
  if (exact) return { route: exact, params: {} };
  const parts = path.split("/");
  for (const [key, route] of Object.entries(routes)) {
    const [routeMethod, pattern] = key.split(" ") as [string, string];
    const names = pattern.split("/");
    if (routeMethod !== method || names.length !== parts.length) continue;
    const params: Record<string, string> = {};
    const isMatch = names.every((name, index) => {
      const part = parts[index]!;
      if (!name.startsWith(":")) return name === part;
      params[name.slice(1)] = part;
      // Ids and handles only: a part can never lead to another route.
      return /^[A-Za-z0-9_-]{1,128}$/.test(part);
    });
    if (isMatch) return { route, params };
  }
  return null;
}
