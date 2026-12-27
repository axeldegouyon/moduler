import {
  type ConsentChoice,
  itemsOf,
  loadScript,
  type Tracker,
  type TrackerFactory,
  type TrackingEvent,
  worthOf,
} from "@modulerjs/config/browser";
import type { GoogleTagBrowserSettings } from "./index.ts";

/** Google's names of the funnel steps. */
const NAMES: Record<TrackingEvent["name"], string> = {
  "product.viewed": "view_item",
  "cart.updated": "add_to_cart",
  "checkout.started": "begin_checkout",
  "order.placed": "purchase",
};

const page = () => window as unknown as { dataLayer?: unknown[] };

/** Give a command to Google's script, which reads it once it is loaded. */
function gtag(..._command: unknown[]): void {
  // Google's script ignores a command that is an array: it must be the `arguments` object.
  // eslint-disable-next-line prefer-rest-params
  (page().dataLayer ??= []).push(arguments);
}

/** The Google tag, loaded only once the visitor agrees: what Google calls basic Consent Mode. */
class GoogleTag implements Tracker {
  readonly purposes = ["marketing"] as const;

  private readonly settings: GoogleTagBrowserSettings;

  /** @param settings The store's tag. */
  constructor(settings: GoogleTagBrowserSettings) {
    this.settings = settings;
  }

  /** @inheritdoc */
  start(choice: ConsentChoice | null): void {
    const { tagId } = this.settings;
    const consent = (isGiven?: boolean) => (isGiven ? "granted" : "denied");
    gtag("consent", "default", {
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
      analytics_storage: "denied",
    });
    gtag("consent", "update", {
      ad_storage: consent(choice?.marketing),
      ad_user_data: consent(choice?.marketing),
      ad_personalization: consent(choice?.marketing),
      analytics_storage: consent(choice?.analytics),
    });
    gtag("js", new Date());
    gtag("config", tagId);
    void loadScript(`https://www.googletagmanager.com/gtag/js?id=${tagId}`);
  }

  /** @inheritdoc */
  track(event: TrackingEvent): void {
    const { tagId, purchaseLabel } = this.settings;
    // Google counts a purchase once per id, even when the page is loaded again.
    const sale = event.name === "order.placed" && { transaction_id: event.eventId };
    gtag("event", NAMES[event.name], {
      ...worthOf(event),
      ...sale,
      items: itemsOf(event).map((item) => ({ ...item, google_business_vertical: "retail" })),
    });
    if (sale && purchaseLabel) {
      gtag("event", "conversion", {
        send_to: `${tagId}/${purchaseLabel}`,
        ...worthOf(event),
        ...sale,
      });
    }
  }
}

/** Builds the tracker of Google Ads. */
export const googleTagTrackers: TrackerFactory<GoogleTagBrowserSettings> = (settings) => [
  new GoogleTag(settings),
];

export default googleTagTrackers;
