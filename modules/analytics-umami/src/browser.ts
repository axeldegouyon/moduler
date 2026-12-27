import {
  loadScript,
  type Tracker,
  type TrackerFactory,
  type TrackingEvent,
  worthOf,
} from "@modulerjs/config/browser";
import type { UmamiBrowserSettings } from "./index.ts";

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

  private readonly settings: UmamiBrowserSettings;

  /** @param settings The script and the site's id. */
  constructor(settings: UmamiBrowserSettings) {
    this.settings = settings;
  }

  /** @inheritdoc */
  start(): void {
    void loadScript(this.settings.scriptUrl, {
      ...siteOf(this.settings),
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

  private readonly settings: UmamiBrowserSettings;

  /** @param settings The script and the site's id. */
  constructor(settings: UmamiBrowserSettings) {
    this.settings = settings;
  }

  /** @inheritdoc */
  start(): void {
    const { href } = new URL("recorder.js", this.settings.scriptUrl);
    void loadScript(href, siteOf(this.settings));
  }
}

/** @param settings The settings. @returns The attributes that both scripts read. */
function siteOf({ websiteId, hostUrl }: UmamiBrowserSettings): Record<string, string> {
  return { "data-website-id": websiteId, ...(hostUrl && { "data-host-url": hostUrl }) };
}

/** Builds Umami's trackers. */
export const umamiTrackers: TrackerFactory<UmamiBrowserSettings> = (settings) => [
  new UmamiTracker(settings),
  ...(settings.sessionReplay ? [new UmamiReplay(settings)] : []),
];

export default umamiTrackers;
