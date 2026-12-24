import type { BrowserEventName, EventProperties } from "@moduler/config";
import { storeApi } from "../client/api.js";
import { consent } from "../consent/manager.js";
import type { PlacedOrder } from "../data/types.js";

interface TrackingWindow {
  umami?: { track(name: string, data?: Record<string, string | number>): void };
  fbq?: (...args: unknown[]) => void;
}

/** Umami's names of the funnel steps. */
const UMAMI_NAMES: Record<BrowserEventName, string> = {
  "product.viewed": "product_view",
  "cart.updated": "add_to_cart",
  "checkout.started": "checkout_start",
};
const META_NAMES: Record<BrowserEventName, string> = {
  "product.viewed": "ViewContent",
  "cart.updated": "AddToCart",
  "checkout.started": "InitiateCheckout",
};

/** Events that happened before Umami's script was ready. */
const waiting: [string, Record<string, string | number>][] = [];

const page = () => window as unknown as TrackingWindow;

/** @param name An event. @param data At most two properties, never personal. */
function toUmami(name: string, data: Record<string, string | number>): void {
  const { umami } = page();
  if (umami) umami.track(name, data);
  else waiting.push([name, data]);
}

/** Send the events that waited for Umami's script. */
export function flushUmami(): void {
  for (const [name, data] of waiting.splice(0)) page().umami?.track(name, data);
}

/** @param value An amount. @param currency Its currency. @returns The two properties of a step. */
function worth(value: number | undefined, currency: string | undefined) {
  return value !== undefined && currency
    ? { value, currency: currency.toUpperCase() }
    : ({} as Record<string, never>);
}

/**
 * Record a step of the funnel: in Umami for everyone, in Meta and the marketing tool only
 * with marketing consent.
 *
 * @param name The event.
 * @param properties Its properties, as the event schema lists them.
 */
export function track<N extends BrowserEventName>(name: N, properties: EventProperties<N>): void {
  const { value, currency, product_id, items } = properties as {
    value?: number;
    currency?: string;
    product_id?: string;
    items?: { product_id: string }[];
  };
  toUmami(UMAMI_NAMES[name], worth(value, currency));
  if (!consent.get()?.marketing) return;
  const eventId = crypto.randomUUID();
  page().fbq?.(
    "track",
    META_NAMES[name],
    {
      ...worth(value, currency),
      content_type: "product",
      content_ids: items ? items.map((item) => item.product_id) : [product_id],
    },
    { eventID: eventId },
  );
  void storeApi("events", {
    method: "POST",
    keepalive: true,
    body: { event_id: eventId, name, properties },
  }).catch(() => undefined);
}

/**
 * Record a purchase, once, right after the order is placed. The server sends the same event
 * with the same id, so that Meta counts it once.
 *
 * @param order The order.
 */
export function trackPurchase(order: PlacedOrder): void {
  const currency = order.currency_code.toUpperCase();
  toUmami("purchase", { revenue: order.total, currency });
  if (!consent.get()?.marketing) return;
  page().fbq?.(
    "track",
    "Purchase",
    { value: order.total, currency, content_type: "product", content_ids: order.product_ids },
    { eventID: order.event_id },
  );
}

/**
 * Start Meta's Pixel. It is called only once marketing is accepted.
 *
 * @param pixelId The store's pixel.
 * @param subjectId The visitor's pseudonymous id, which the server sends too.
 */
export function startMetaPixel(pixelId: string, subjectId: string): void {
  const target = window as unknown as TrackingWindow & { _fbq?: unknown };
  if (target.fbq) return;
  const queue: unknown[][] = [];
  const fbq = Object.assign(
    (...args: unknown[]) => {
      const { callMethod } = fbq as { callMethod?: (...args: unknown[]) => void };
      if (callMethod) callMethod.apply(fbq, args);
      else queue.push(args);
    },
    { queue, loaded: true, version: "2.0", push: undefined as unknown },
  );
  fbq.push = fbq;
  target.fbq = fbq;
  target._fbq = fbq;
  const script = document.createElement("script");
  script.async = true;
  script.src = "https://connect.facebook.net/en_US/fbevents.js";
  document.head.append(script);
  fbq("init", pixelId, { external_id: subjectId });
  fbq("track", "PageView");
}
