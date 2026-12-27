"use client";

import { googleTagTrackers } from "@modulerjs/integration-analytics-google-tag/browser";
import { metaTrackers } from "@modulerjs/integration-analytics-meta/browser";
import { umamiTrackers } from "@modulerjs/integration-analytics-umami/browser";
import type { Trackers } from "@modulerjs/storefront-kit";

/**
 * The browser side of the analytics integrations of `store/integrations.ts`, by name. Only
 * those of `STORE_ANALYTICS_ADAPTER_KEYS` start, and only with the consent they need. A tracker of
 * your own implements `Tracker` of `@modulerjs/config/browser`.
 */
export const trackers: Trackers = {
  umami: umamiTrackers,
  meta: metaTrackers,
  googleTag: googleTagTrackers,
};
