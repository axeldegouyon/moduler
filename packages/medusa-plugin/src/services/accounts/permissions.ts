import type { OperatorRole } from "../../modules/accounts/service";

type Access = "read" | "write";
/** What each role may do in an area. A role that is not named may do nothing there. */
type Rule = Partial<Record<OperatorRole, Access>>;

const everyone = (access: Access): Rule => ({ OWNER: access, MANAGER: access, SUPPORT: access });
const customerCare = everyone("write");
/** Managers work there, and support reads what a screen about an order shows. */
const shared: Rule = { OWNER: "write", MANAGER: "write", SUPPORT: "read" };
const management: Rule = { OWNER: "write", MANAGER: "write" };
/** The settings of the store that other screens read. */
const reference: Rule = { OWNER: "write", MANAGER: "read", SUPPORT: "read" };
const settings: Rule = { OWNER: "write", MANAGER: "read" };
const readOnly = everyone("read");

/** @param rule A rule. @param names The areas it is for. @returns One entry per area. */
const areas = (rule: Rule, ...names: string[]) => names.map((name) => [name, rule] as const);

/**
 * The areas of Medusa's admin API, by the first part of their path. One that is missing here is
 * for owners only, so that a new version of Medusa opens nothing by itself.
 */
const MEDUSA_AREAS: ReadonlyMap<string, Rule> = new Map([
  ...areas(
    customerCare,
    "orders",
    "order-changes",
    "order-edits",
    "draft-orders",
    "returns",
    "claims",
    "exchanges",
    "payments",
    "payment-collections",
    "fulfillments",
    "customers",
    // The columns and filters each operator keeps for their own lists.
    "views",
  ),
  ...areas(shared, "customer-groups", "products", "product-variants", "inventory-items"),
  ...areas(shared, "promotions", "reservations", "price-lists"),
  ...areas(
    management,
    "campaigns",
    "collections",
    "product-categories",
    "product-options",
    "product-tags",
    "product-types",
    "search",
    "translations",
    "uploads",
  ),
  ...areas(
    reference,
    "currencies",
    "fulfillment-providers",
    "fulfillment-sets",
    "layouts",
    "locales",
    "price-preferences",
    "refund-reasons",
    "regions",
    "return-reasons",
    "sales-channels",
    "shipping-option-types",
    "shipping-options",
    "shipping-profiles",
    "stock-locations",
    "stores",
  ),
  ...areas(settings, "tax-providers", "tax-rates", "tax-regions"),
  ...areas(
    readOnly,
    "cloud",
    "feature-flags",
    "modules",
    "notifications",
    "plugins",
    "property-labels",
    "search-indexes",
  ),
  // The Accounts page changes them, because an account always needs a role.
  ...areas({ OWNER: "read" }, "users", "invites"),
]);

/** The areas of Moduler's own admin API. One that is missing here is for owners only. */
const MODULER_AREAS: ReadonlyMap<string, Rule> = new Map([
  ...areas(customerCare, "subscriptions", "supplier-orders", "withdrawals"),
  ...areas(shared, "disputes", "invoices"),
  ...areas(
    management,
    "ad-spend",
    "affiliates",
    "claims",
    "commissions",
    "coupons",
    "economics",
    "media",
    "pages",
    "payouts",
    "pnl",
    "products",
    "reviews",
    "seo",
    "supplier",
    "vat",
  ),
]);

/** What any session may do without a role: read and edit its own profile, and set it up. */
const OWN_PROFILE = /^\/admin\/(users\/me|moduler\/accounts\/me)$/;

/**
 * Tell whether an operator may send a request to the admin API.
 *
 * @param role Their role; null when they have none.
 * @param method The HTTP method.
 * @param path The path as it was sent, without its query.
 * @returns True when they may.
 */
export function isAllowed(role: OperatorRole | null, method: string, path: string): boolean {
  if (OWN_PROFILE.test(path)) return true;
  if (!role) return false;
  const isRead = method === "GET" || method === "HEAD" || method === "OPTIONS";
  const [, , area = "", ownArea = ""] = path.split("/");
  const rule = area === "moduler" ? MODULER_AREAS.get(ownArea) : MEDUSA_AREAS.get(area);
  const access = rule ? rule[role] : role === "OWNER" ? "write" : undefined;
  return access === "write" || (access === "read" && isRead);
}
