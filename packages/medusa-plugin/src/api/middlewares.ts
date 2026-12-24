import {
  authenticate,
  defineMiddlewares,
  type MedusaNextFunction,
  type MedusaRequest,
  type MedusaResponse,
} from "@medusajs/framework/http";
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";
import { RateLimiter } from "../lib/rate-limit";
import { getRuntime } from "../runtime";

const limiter = new RateLimiter();

/** What the admin reads to show the profile, where a second factor is set up. None is about a customer. */
const OPEN_ADMIN_PATHS =
  /^\/admin\/(users\/me|feature-flags|modules|stores|search-indexes|cloud\/announcements|layouts\/[\w./-]+)$/;

/**
 * Limit how often one address calls a group of endpoints.
 *
 * @param group The group that shares a counter.
 * @param factor Multiplies the store's limit, for endpoints a normal visit calls often.
 * @returns The middleware.
 */
function rateLimit(group: string, factor = 1) {
  return (req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
    const { requestsPerMinute } = getRuntime(req.scope).config.security;
    if (limiter.accept(`${group}:${req.ip}`, requestsPerMinute * factor)) return next();
    res.setHeader("retry-after", "60");
    res.status(429).json({ type: "too_many_requests", message: "Try again in a minute" });
  };
}

/** Refuse the admin to users who signed in without a second factor. */
function requireSecondFactor(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
): void {
  const { auth_context } = req as MedusaRequest & {
    auth_context?: { actor_type?: string; mfa_enabled?: boolean };
  };
  if (auth_context?.actor_type !== "user" || auth_context.mfa_enabled) return next();
  if (req.method === "GET" && OPEN_ADMIN_PATHS.test(req.originalUrl.split("?")[0])) return next();
  next(
    new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Set up a second factor in your profile, then sign in again",
    ),
  );
}

/** Refuse short passwords to operators, the only accounts that have one. */
function strongPassword(req: MedusaRequest, _res: MedusaResponse, next: MedusaNextFunction): void {
  const { password } = (req.body ?? {}) as { password?: unknown };
  const { adminPasswordLength } = getRuntime(req.scope).config.security;
  if (typeof password === "string" && password.length >= adminPasswordLength) return next();
  next(
    new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Choose a password of at least ${adminPasswordLength} characters`,
    ),
  );
}

/** Log who changed what through Moduler's admin, without the content of the change. */
function audit(req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction): void {
  if (req.method === "GET") return next();
  const { auth_context } = req as MedusaRequest & { auth_context?: { actor_id?: string } };
  const path = req.originalUrl.split("?")[0];
  res.on("finish", () => {
    req.scope
      .resolve(ContainerRegistrationKeys.LOGGER)
      .info(`Admin change: ${req.method} ${path} by ${auth_context?.actor_id} (${res.statusCode})`);
  });
  next();
}

const signedInCustomer = authenticate("customer", ["bearer"]);

/** Ask for a signed-in customer, except on the page that a signed email link opens. */
function customerOnly(req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction): void {
  if (req.originalUrl.split("?")[0] === "/store/moduler/subscriptions/link") return next();
  signedInCustomer(req, res, next);
}

export default defineMiddlewares({
  routes: [
    { matcher: "/auth/*", method: ["POST"], middlewares: [rateLimit("auth")] },
    ...["register", "update"].map((action) => ({
      matcher: `/auth/user/emailpass/${action}`,
      method: ["POST" as const],
      middlewares: [strongPassword],
    })),
    { matcher: "/admin/*", middlewares: [requireSecondFactor] },
    { matcher: "/admin/moduler/*", middlewares: [audit] },
    {
      matcher: "/admin/moduler/*",
      method: ["POST"],
      // A CSV of up to two million characters.
      bodyParser: { sizeLimit: "8mb" },
    },
    ...["cards", "one-click", "subscriptions"].map((area) => ({
      matcher: `/store/moduler/${area}*`,
      middlewares: [customerOnly],
    })),
    ...["me", "payout-method"].map((page) => ({
      matcher: `/store/moduler/affiliate-portal/${page}`,
      middlewares: [authenticate("affiliate", ["bearer"])],
    })),
    { matcher: "/store/moduler/sign-in*", middlewares: [rateLimit("sign-in")] },
    { matcher: "/store/moduler/affiliate-portal/sign-in*", middlewares: [rateLimit("sign-in")] },
    { matcher: "/store/carts/:id/complete", middlewares: [rateLimit("checkout")] },
    { matcher: "/store/payment-collections*", middlewares: [rateLimit("checkout", 2)] },
    { matcher: "/store/carts/:id/promotions", middlewares: [rateLimit("coupon")] },
    { matcher: "/store/moduler/cart-code", middlewares: [rateLimit("coupon")] },
    { matcher: "/store/moduler/events", middlewares: [rateLimit("events", 10)] },
    { matcher: "/store/moduler/products/*", middlewares: [rateLimit("read", 20)] },
    { matcher: "/store/moduler/carts/*", middlewares: [rateLimit("checkout", 4)] },
    { matcher: "/store/moduler/delivery-estimate", middlewares: [rateLimit("read", 20)] },
    {
      matcher: "/store/moduler/*",
      method: ["POST", "DELETE"],
      middlewares: [rateLimit("forms", 2)],
    },
    { matcher: "/store/moduler/affiliates/*", middlewares: [rateLimit("affiliate")] },
    {
      matcher: "/store/moduler/order-status",
      method: ["POST"],
      middlewares: [rateLimit("lookup")],
    },
    {
      matcher: "/store/moduler/withdrawals/lookup",
      method: ["POST"],
      middlewares: [rateLimit("lookup")],
    },
    {
      matcher: "/store/moduler/reviews",
      method: ["POST"],
      // Several reviews of three photos each, in base64.
      bodyParser: { sizeLimit: "60mb" },
    },
    { matcher: "/hooks/moduler/*", method: ["POST"], bodyParser: { preserveRawBody: true } },
  ],
});
