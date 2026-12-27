import {
  type ConsentChoice,
  itemsOf,
  loadScript,
  type Tracker,
  type TrackerFactory,
  type TrackingEvent,
  worthOf,
} from "@modulerjs/config/browser";
import { contentsOf } from "./contents.ts";
import { META_EVENTS, type MetaBrowserSettings } from "./index.ts";

type Pixel = (...args: unknown[]) => void;

const page = () => window as unknown as { fbq?: Pixel; _fbq?: Pixel };

/** Meta's Pixel, only with marketing consent. */
class MetaPixel implements Tracker {
  readonly purposes = ["marketing"] as const;

  private readonly settings: MetaBrowserSettings;

  /** @param settings The store's pixel. */
  constructor(settings: MetaBrowserSettings) {
    this.settings = settings;
  }

  /** @inheritdoc */
  start(choice: ConsentChoice | null): void {
    page().fbq ??= createQueue();
    page()._fbq ??= page().fbq;
    void loadScript("https://connect.facebook.net/en_US/fbevents.js");
    page().fbq!("init", this.settings.pixelId, { external_id: choice?.subjectId });
    page().fbq!("track", "PageView");
  }

  /** @inheritdoc */
  track(event: TrackingEvent): void {
    page().fbq?.(
      "track",
      META_EVENTS[event.name],
      { ...worthOf(event), ...contentsOf(event.name, itemsOf(event)) },
      { eventID: event.eventId },
    );
  }
}

/** @returns The function Meta's script expects to find: it keeps the calls until it is ready. */
function createQueue(): Pixel {
  const queue: unknown[][] = [];
  const fbq = Object.assign(
    (...args: unknown[]) => {
      const { callMethod } = fbq as { callMethod?: Pixel };
      if (callMethod) callMethod.apply(fbq, args);
      else queue.push(args);
    },
    { queue, loaded: true, version: "2.0", push: undefined as unknown },
  );
  fbq.push = fbq;
  return fbq;
}

/** Builds Meta's tracker. */
export const metaTrackers: TrackerFactory<MetaBrowserSettings> = (settings) => [
  new MetaPixel(settings),
];

export default metaTrackers;
