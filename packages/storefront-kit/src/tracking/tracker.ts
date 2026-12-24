import type { BrowserEventName, EventProperties } from "@moduler/config";
import type { ConsentChoice } from "../consent/choice.js";
import type { PublicConfig } from "../data/public-config.js";

/** What a visitor does, as every tracker receives it. It never holds personal data. */
export type TrackingEvent =
  | {
      [Name in BrowserEventName]: {
        name: Name;
        /** The backend sends the same id, so that a tool that receives both counts one. */
        eventId: string;
        properties: EventProperties<Name>;
      };
    }[BrowserEventName]
  | {
      name: "order.placed";
      eventId: string;
      properties: { value: number; currency: string; product_ids: string[] };
    };

/** A tool that measures visits in the browser. */
export interface Tracker {
  /**
   * The purposes the visitor must accept one of first. The list is empty only for a tool that
   * stores nothing on their device and follows nobody from one visit to the next.
   */
  purposes: readonly ("analytics" | "marketing")[];
  /**
   * Load the tool. It is called once, as soon as the visitor's choice allows it.
   *
   * @param choice The visitor's choice, or null while there is none.
   */
  start?(choice: ConsentChoice | null): void;
  /**
   * Record an event. It is only called once the tool has started.
   *
   * @param event What happened.
   */
  track?(event: TrackingEvent): void;
}

/** Builds the trackers of a tool from the store's public config. */
export type TrackerFactory = (config: PublicConfig) => readonly Tracker[];

/** @param event An event. @returns Its value and currency, when it has both. */
export function worthOf(event: TrackingEvent): { value: number; currency: string } | null {
  const { value, currency } = event.properties as { value?: number; currency?: string };
  return value !== undefined && currency ? { value, currency: currency.toUpperCase() } : null;
}

/** @param event An event. @returns The products it is about. */
export function productsOf(event: TrackingEvent): string[] {
  if (event.name === "order.placed") return event.properties.product_ids;
  if (event.name === "product.viewed") return [event.properties.product_id];
  return event.properties.items.map((item) => item.product_id);
}

/**
 * Add a script to the page.
 *
 * @param src Its address, whose origin the security policy must allow.
 * @param attributes Its other attributes.
 * @returns A promise that ends once the script has run, and never when it is blocked.
 */
export function loadScript(src: string, attributes: Record<string, string> = {}): Promise<void> {
  return new Promise((resolve) => {
    const script = document.createElement("script");
    script.async = true;
    script.src = src;
    for (const [name, value] of Object.entries(attributes)) script.setAttribute(name, value);
    script.addEventListener("load", () => resolve());
    document.head.append(script);
  });
}
