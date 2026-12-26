import {
  authenticate,
  defineMiddlewares,
  type MedusaNextFunction,
  type MedusaRequest,
  type MedusaResponse,
} from "@medusajs/framework/http";
import { RateLimiter } from "../lib/rate-limit";
import { getBaseConfig } from "../runtime";
import { checkInvite, recordChanges, requireRole, requireSecondFactor } from "./admin-guards";
import { receiveDisputes } from "./dispute-webhooks";
import {
  limitPasswordLinks,
  onlyPost,
  recordPasswordChange,
  slowLookups,
  slowPasswords,
  slowSecondFactors,
  strongPassword,
} from "./sign-in-guards";

const limiter = new RateLimiter();

/**
 * Limit how often one address calls a group of endpoints.
 *
 * @param group The group that shares a counter.
 * @param factor Multiplies the store's limit, for endpoints a normal visit calls often.
 * @returns The middleware.
 */
function rateLimit(group: string, factor = 1) {
  return (req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
    const { requestsPerMinute } = getBaseConfig(req.scope).security;
    if (limiter.accept(`${group}:${req.ip}`, requestsPerMinute * factor)) return next();
    res.setHeader("retry-after", "60");
    res.status(429).json({ type: "too_many_requests", message: "Try again in a minute" });
  };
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
    { matcher: "/auth/user/emailpass", method: ["GET"], middlewares: [onlyPost] },
    { matcher: "/auth/user/emailpass", method: ["POST"], middlewares: [slowPasswords] },
    {
      matcher: "/auth/mfa/challenges/:id/verify",
      method: ["POST"],
      middlewares: [slowSecondFactors],
    },
    {
      matcher: "/auth/user/emailpass/reset-password",
      method: ["POST"],
      middlewares: [limitPasswordLinks],
    },
    {
      matcher: "/auth/user/emailpass/register",
      method: ["POST"],
      middlewares: [strongPassword],
    },
    {
      matcher: "/auth/user/emailpass/update",
      method: ["POST"],
      middlewares: [strongPassword, recordPasswordChange],
    },
    { matcher: "/admin/*", middlewares: [recordChanges, requireSecondFactor, requireRole] },
    { matcher: "/admin/invites/accept", method: ["POST"], middlewares: [checkInvite] },
    {
      matcher: "/admin/moduler/*",
      method: ["POST"],
      // A CSV of up to two million characters.
      bodyParser: { sizeLimit: "8mb" },
    },
    // A picture of up to 20 MB, in base64.
    { matcher: "/admin/moduler/media", method: ["POST"], bodyParser: { sizeLimit: "28mb" } },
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
      middlewares: [rateLimit("lookup"), slowLookups],
    },
    {
      matcher: "/store/moduler/withdrawals/lookup",
      method: ["POST"],
      middlewares: [rateLimit("lookup"), slowLookups],
    },
    {
      matcher: "/store/moduler/reviews",
      method: ["POST"],
      // Several reviews of three photos each, in base64.
      bodyParser: { sizeLimit: "60mb" },
    },
    { matcher: "/hooks/payment/:provider", method: ["POST"], middlewares: [receiveDisputes] },
    { matcher: "/hooks/moduler/*", method: ["POST"], bodyParser: { preserveRawBody: true } },
  ],
});
