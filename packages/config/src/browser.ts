import type { BrowserEventName, EventProperties } from "./events.js";

/** A visitor's choice, kept in a cookie so that the server can read it too. */
export interface ConsentChoice {
  /** Random pseudonymous id, created with the first choice. */
  subjectId: string;
  analytics: boolean;
  marketing: boolean;
  policyVersion: string;
  /** When the choice was made, in milliseconds. */
  at: number;
}

/** What a visitor may agree to. */
export type TrackingPurpose = "analytics" | "marketing";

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
      properties: {
        value: number;
        currency: string;
        items: { product_id: string; quantity: number }[];
      };
    };

/** Port to a tool that measures visits in the browser. */
export interface Tracker {
  /**
   * The purposes the visitor must accept one of first. The list is empty only for a tool that
   * stores nothing on their device and follows nobody from one visit to the next.
   */
  purposes: readonly TrackingPurpose[];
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

/** Builds the trackers of a tool from the settings its definition gives to the browser. */
export type TrackerFactory<Settings = never> = (settings: Settings) => readonly Tracker[];

/** What the component of a payment provider receives. Nothing is charged before the visitor pays. */
export interface PaymentRendererProps<Settings = never> {
  /** What the provider's definition gives to the browser. */
  settings: Settings;
  amount: number;
  currency: string;
  /** The language of the page, such as `fr` or `fr-BE`. */
  locale: string;
  /** Whether the amount is high enough for the methods that let the customer pay later. */
  offersPayLater: boolean;
  /** The card must be saved, because the cart holds a subscription. */
  mustSaveCard: boolean;
  /** The visitor is signed in and may choose to save their card. */
  canSaveCard: boolean;
  /**
   * Check that the visitor agreed to what the order needs, then open the payment.
   * Resolves to null when something is still missing.
   */
  start: (options?: { saveCard?: boolean }) => Promise<{ data: Record<string, unknown> } | null>;
  /** Place the order once the provider has accepted the payment. */
  finish: () => Promise<void>;
  /** Tell the visitor that the payment failed; null removes the message. */
  fail: (reason?: string | null) => void;
  /** Where a bank sends the visitor back. */
  returnUrl: string;
}

/** @param event An event. @returns Its value and currency, when it has both. */
export function worthOf(event: TrackingEvent): { value: number; currency: string } | null {
  const { value, currency } = event.properties as { value?: number; currency?: string };
  return value !== undefined && currency ? { value, currency: currency.toUpperCase() } : null;
}

/** @param event An event. @returns The products it is about, with their quantity. */
export function itemsOf(event: TrackingEvent): { id: string; quantity: number }[] {
  if (event.name === "product.viewed") return [{ id: event.properties.product_id, quantity: 1 }];
  return event.properties.items.map(({ product_id, quantity }) => ({ id: product_id, quantity }));
}

/**
 * Add a script to the page.
 *
 * @param src Its address, whose origin the integration's definition must list.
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
