import { z } from "zod";
import { countryCodeSchema, currencyCodeSchema, localeSchema } from "./money.js";

/** Version of the event envelope and property lists, sent with every event. */
export const EVENT_SCHEMA_VERSION = 1;

export const FULFILMENT_STAGES = [
  "RECEIVED",
  "PREPARING",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
] as const;
export type FulfilmentStage = (typeof FULFILMENT_STAGES)[number];

export const CONSENT_PURPOSES = ["ANALYTICS", "MARKETING"] as const;
export type ConsentPurpose = (typeof CONSENT_PURPOSES)[number];

/** Identifiers and codes only: the pattern leaves no room for free text or an email. */
const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, "must be an identifier");
const code = z.string().regex(/^[A-Za-z0-9._-]{1,64}$/, "must be a code");
const handle = z.string().regex(/^[a-z0-9-]{1,128}$/, "must be a handle");
const money = z.number().finite();
const quantity = z.number().int().positive().max(10_000);

const item = z.strictObject({
  product_id: id,
  variant_id: id,
  quantity,
  unit_price: money.optional(),
});
const items = z.array(item).max(100);
const priced = { value: money, currency: currencyCodeSchema };
const orderRef = { order_id: id, order_number: z.number().int().positive() };
const subscriptionRef = { subscription_id: id, variant_id: id, interval_days: quantity };

/** Allow-listed properties of each event. A key that is not listed is rejected. */
export const EVENT_PROPERTIES = {
  "product.viewed": z.strictObject({
    product_id: id,
    variant_id: id.optional(),
    handle: handle.optional(),
    value: money.optional(),
    currency: currencyCodeSchema.optional(),
  }),
  "product.browse_abandoned": z.strictObject({ product_id: id }),
  "cart.updated": z.strictObject({ cart_id: id, items, ...priced }),
  "cart.abandoned": z.strictObject({
    cart_id: id,
    step: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    coupon_code: code.optional(),
    items,
    ...priced,
  }),
  "cart.lost": z.strictObject({ cart_id: id, ...priced }),
  "checkout.started": z.strictObject({ cart_id: id, items, ...priced }),
  "order.placed": z.strictObject({
    ...orderRef,
    cart_id: id.optional(),
    items,
    ...priced,
    country: countryCodeSchema.optional(),
  }),
  "order.stage_changed": z.strictObject({ ...orderRef, stage: z.enum(FULFILMENT_STAGES) }),
  "order.shipped": z.strictObject({ ...orderRef, carrier: code.optional() }),
  "order.delivered": z.strictObject({ ...orderRef, product_ids: z.array(id).max(100) }),
  "order.refunded": z.strictObject({ ...orderRef, refund_id: id, ...priced }),
  "order.withdrawn": z.strictObject({ ...orderRef, withdrawal_id: id }),
  "order.cross_sell_due": z.strictObject({ ...orderRef, product_ids: z.array(id).max(100) }),
  "review.requested": z.strictObject(orderRef),
  "customer.inactive": z.strictObject({
    step: z.union([z.literal(1), z.literal(2)]),
    coupon_code: code.optional(),
  }),
  "contact.captured": z.strictObject({ source: code, locale: localeSchema, opt_in: z.boolean() }),
  "contact.suppressed": z.strictObject({ reason: code }),
  "affiliate.attributed": z.strictObject({
    order_id: id,
    affiliate_id: id,
    source: z.enum(["CODE", "LINK"]),
  }),
  "subscription.created": z.strictObject(subscriptionRef),
  "subscription.renewed": z.strictObject({ ...subscriptionRef, order_id: id, ...priced }),
  "subscription.payment_failed": z.strictObject({ ...subscriptionRef, attempt: quantity }),
  "subscription.paused": z.strictObject(subscriptionRef),
  "subscription.cancelled": z.strictObject(subscriptionRef),
} as const;

export type EventName = keyof typeof EVENT_PROPERTIES;
export type EventProperties<N extends EventName> = z.output<(typeof EVENT_PROPERTIES)[N]>;

export const EVENT_NAMES = Object.keys(EVENT_PROPERTIES) as [EventName, ...EventName[]];

/** Events a browser may post; every other event is written by the server only. */
export const BROWSER_EVENTS = [
  "product.viewed",
  "cart.updated",
  "checkout.started",
] as const satisfies readonly EventName[];
export type BrowserEventName = (typeof BROWSER_EVENTS)[number];

/** Random pseudonymous id of a visitor. */
export const subjectIdSchema = z.uuid();
export const eventIdSchema = z.uuid();

export interface CommerceEvent<N extends EventName = EventName> {
  eventId: string;
  name: N;
  schemaVersion: number;
  occurredAt: Date;
  subjectId: string;
  customerId?: string;
  properties: EventProperties<N>;
}

/** Raised when an event is unknown or carries a property outside its allow-list. */
export class InvalidEventError extends Error {
  /**
   * @param eventName The rejected event.
   * @param problems What is wrong, by property path; values are never included.
   */
  constructor(
    readonly eventName: string,
    readonly problems: readonly string[],
  ) {
    super(`Invalid event ${eventName}: ${problems.join("; ")}`);
    this.name = "InvalidEventError";
  }
}

/**
 * Tell whether a string names an event of the schema.
 *
 * @param name The name to check.
 * @returns True when the event exists.
 */
export function isEventName(name: string): name is EventName {
  return Object.hasOwn(EVENT_PROPERTIES, name);
}

/**
 * Validate the properties of an event against its allow-list.
 *
 * @param name The event name.
 * @param properties The properties to check.
 * @returns The validated properties.
 * @throws {InvalidEventError} If the event is unknown or a property is missing, invalid or not listed.
 */
export function parseEventProperties<N extends EventName>(
  name: N,
  properties: unknown,
): EventProperties<N> {
  if (!isEventName(name)) throw new InvalidEventError(String(name), ["unknown event"]);
  const result = EVENT_PROPERTIES[name].safeParse(properties);
  if (!result.success) {
    throw new InvalidEventError(
      name,
      result.error.issues.map((issue) => `${issue.path.join(".") || "properties"}: ${issue.code}`),
    );
  }
  return result.data as EventProperties<N>;
}
