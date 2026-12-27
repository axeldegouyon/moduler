import type { TrackerFactory, TrackingEvent } from "@modulerjs/config/browser";

declare global {
  interface Window {
    /** What the visitor did since the page was loaded, once they accepted analytics. */
    modulerSandbox?: TrackingEvent[];
  }
}

/** Keeps the events of the browser in `window.modulerSandbox`, to read them in its console. */
export const sandboxTrackers: TrackerFactory = () => [
  {
    purposes: ["analytics"],
    start: () => void (window.modulerSandbox ??= []),
    track: (event) => void window.modulerSandbox?.push(event),
  },
];

export default sandboxTrackers;
