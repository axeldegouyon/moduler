import type { ConsentChoice } from "../consent/choice.js";
import {
  loadScript,
  productsOf,
  type Tracker,
  type TrackerFactory,
  type TrackingEvent,
  worthOf,
} from "./tracker.js";

type Pixel = (...args: unknown[]) => void;

const NAMES: Record<TrackingEvent["name"], string> = {
  "product.viewed": "ViewContent",
  "cart.updated": "AddToCart",
  "checkout.started": "InitiateCheckout",
  "order.placed": "Purchase",
};

const page = () => window as unknown as { fbq?: Pixel; _fbq?: Pixel };

/** Meta's Pixel, only with marketing consent. */
class MetaPixel implements Tracker {
  readonly purposes = ["marketing"] as const;

  /** @param pixelId The store's pixel. */
  constructor(private readonly pixelId: string) {}

  /** @inheritdoc */
  start(choice: ConsentChoice | null): void {
    page().fbq ??= createQueue();
    page()._fbq ??= page().fbq;
    void loadScript("https://connect.facebook.net/en_US/fbevents.js");
    page().fbq!("init", this.pixelId, { external_id: choice?.subjectId });
    page().fbq!("track", "PageView");
  }

  /** @inheritdoc */
  track(event: TrackingEvent): void {
    page().fbq?.(
      "track",
      NAMES[event.name],
      { ...worthOf(event), content_type: "product", content_ids: productsOf(event) },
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

/** Builds Meta's tracker, when the store has a pixel. */
export const metaTrackers: TrackerFactory = ({ analytics }) =>
  analytics.metaPixelId ? [new MetaPixel(analytics.metaPixelId)] : [];
