import type { BrowserEventName, EventProperties } from "@moduler/config";
import type { ConsentChoice } from "../consent/choice.js";
import { consent } from "../consent/manager.js";
import type { PlacedOrder } from "../data/types.js";
import type { Tracker, TrackingEvent } from "./tracker.js";

/** Gives each event to the trackers that the visitor's choice allows. */
class TrackerHub {
  #trackers: readonly Tracker[] | null = null;
  readonly #started = new Set<Tracker>();
  /** Events that happened before the page chose its trackers. */
  readonly #waiting: TrackingEvent[] = [];

  /**
   * Choose the trackers. The first call counts: they live as long as the page.
   *
   * @param trackers The store's trackers.
   */
  start(trackers: readonly Tracker[]): void {
    if (this.#trackers) return;
    this.#trackers = trackers;
    this.#startAllowed();
    consent.subscribe(() => this.#startAllowed());
    for (const event of this.#waiting.splice(0)) this.record(event);
  }

  /** @param event What happened. */
  record(event: TrackingEvent): void {
    if (!this.#trackers) {
      this.#waiting.push(event);
      return;
    }
    const choice = consent.get();
    for (const tracker of this.#started) {
      if (isAllowed(tracker, choice)) attempt(() => tracker.track?.(event));
    }
  }

  /** Start the trackers that the choice now allows. */
  #startAllowed(): void {
    const choice = consent.get();
    for (const tracker of this.#trackers ?? []) {
      if (this.#started.has(tracker) || !isAllowed(tracker, choice)) continue;
      this.#started.add(tracker);
      attempt(() => tracker.start?.(choice));
    }
  }
}

/** @param tracker A tracker. @param choice The visitor's choice. @returns Whether it may run. */
function isAllowed({ purposes }: Tracker, choice: ConsentChoice | null): boolean {
  return purposes.length === 0 || purposes.some((purpose) => choice?.[purpose] === true);
}

/** @param action Something a tracker does, which must never break the page. */
function attempt(action: () => void): void {
  try {
    action();
  } catch (error) {
    console.error("A tracker failed", error);
  }
}

const hub = new TrackerHub();

/** @param trackers The store's trackers, started as soon as the visitor's choice allows it. */
export const startTrackers = (trackers: readonly Tracker[]): void => hub.start(trackers);

/**
 * Record a step of the funnel.
 *
 * @param name The event.
 * @param properties Its properties, as the event schema lists them.
 */
export function track<N extends BrowserEventName>(name: N, properties: EventProperties<N>): void {
  hub.record({ name, eventId: crypto.randomUUID(), properties } as TrackingEvent);
}

/**
 * Record a purchase, once, right after the order is placed. The server sends the same event
 * with the same id, so that a tool that receives both counts it once.
 *
 * @param order The order.
 */
export function trackPurchase(order: PlacedOrder): void {
  const { total, currency_code, product_ids } = order;
  hub.record({
    name: "order.placed",
    eventId: order.event_id ?? crypto.randomUUID(),
    properties: { value: total, currency: currency_code, product_ids },
  });
}
