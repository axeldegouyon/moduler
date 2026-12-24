import { storeApi } from "../client/api.js";
import type { Tracker, TrackerFactory, TrackingEvent } from "./tracker.js";

/** Gives the browsing events to the backend, which passes them on to its own tools. */
class BackendTracker implements Tracker {
  /** @param purposes What the backend's tools are for. It checks the consent of each one again. */
  constructor(readonly purposes: Tracker["purposes"]) {}

  /** @inheritdoc */
  track({ name, eventId, properties }: TrackingEvent): void {
    // The backend already knows its orders.
    if (name === "order.placed") return;
    void storeApi("events", {
      method: "POST",
      keepalive: true,
      body: { event_id: eventId, name, properties },
    }).catch(() => undefined);
  }
}

/** Builds the tracker of the backend: marketing always has a use, analytics only with a tool. */
export const backendTrackers: TrackerFactory = ({ analytics }) => [
  new BackendTracker(analytics.hasServerSinks ? ["analytics", "marketing"] : ["marketing"]),
];
