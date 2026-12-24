import {
  loadScript,
  type Tracker,
  type TrackerFactory,
  type TrackingEvent,
  worthOf,
} from "./tracker.js";

type Data = Record<string, string | number>;

/** Umami's names of the funnel steps. */
const NAMES: Record<TrackingEvent["name"], string> = {
  "product.viewed": "product_view",
  "cart.updated": "add_to_cart",
  "checkout.started": "checkout_start",
  "order.placed": "purchase",
};

const umami = () =>
  (window as unknown as { umami?: { track(name: string, data?: Data): void } }).umami;

/** Counts the visits of everyone, because Umami is cookieless. */
class UmamiTracker implements Tracker {
  readonly purposes = [];
  /** Events that happened before the script was ready. */
  readonly #waiting: [string, Data][] = [];

  /** @param site The script and the site's id. */
  constructor(private readonly site: { scriptUrl: string; websiteId: string }) {}

  /** @inheritdoc */
  start(): void {
    const { scriptUrl, websiteId } = this.site;
    void loadScript(scriptUrl, {
      "data-website-id": websiteId,
      // The links of emails carry their token there.
      "data-exclude-hash": "true",
    }).then(() => {
      for (const [name, data] of this.#waiting.splice(0)) umami()?.track(name, data);
    });
  }

  /** @inheritdoc */
  track(event: TrackingEvent): void {
    const worth = worthOf(event);
    // Umami sums the property named "revenue" in its revenue report.
    const data: Data =
      worth && event.name === "order.placed"
        ? { revenue: worth.value, currency: worth.currency }
        : { ...worth };
    const script = umami();
    if (script) script.track(NAMES[event.name], data);
    else this.#waiting.push([NAMES[event.name], data]);
  }
}

/** Records the sessions of the visitors who accept analytics. */
class UmamiReplay implements Tracker {
  readonly purposes = ["analytics"] as const;

  /** @param site The script and the site's id. */
  constructor(private readonly site: { scriptUrl: string; websiteId: string }) {}

  /** @inheritdoc */
  start(): void {
    const { scriptUrl, websiteId } = this.site;
    void loadScript(new URL("recorder.js", scriptUrl).href, { "data-website-id": websiteId });
  }
}

/** Builds Umami's trackers. */
export const umamiTrackers: TrackerFactory = ({ analytics, flags }) => {
  const site = analytics.umami;
  if (!site) return [];
  return [new UmamiTracker(site), ...(flags.sessionReplay ? [new UmamiReplay(site)] : [])];
};
