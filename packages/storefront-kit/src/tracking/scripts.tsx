"use client";

import { useEffect } from "react";
import { useStore } from "../client/store.js";
import type { PublicConfig } from "../data/public-config.js";
import { backendTrackers } from "./backend.js";
import { metaTrackers } from "./meta.js";
import { startTrackers } from "./track.js";
import type { Tracker, TrackerFactory } from "./tracker.js";
import { umamiTrackers } from "./umami.js";

/** The trackers every store can name in `analytics.adapterKey`, next to those it installs. */
const INSTALLED: Readonly<Record<string, TrackerFactory>> = {
  none: () => [],
  umami: umamiTrackers,
};

/**
 * Loads the store's measuring tools, each one only once the visitor accepted what it is for.
 *
 * @param props The trackers the store installs, by the name `analytics.adapterKey` gives them.
 */
export function TrackingScripts({
  trackers,
}: {
  trackers?: Readonly<Record<string, TrackerFactory>>;
}) {
  const { config } = useStore();
  useEffect(() => startTrackers(createTrackers(config, trackers)), [config, trackers]);
  return null;
}

/** @param config The public config. @param own The store's trackers. @returns The ones it uses. */
function createTrackers(
  config: PublicConfig,
  own: Readonly<Record<string, TrackerFactory>> = {},
): Tracker[] {
  const { adapterKey } = config.analytics;
  const installed = { ...INSTALLED, ...own };
  const chosen = Object.hasOwn(installed, adapterKey) ? installed[adapterKey] : undefined;
  // Without statistics the store still sells, so the page goes on.
  if (!chosen) console.error(`analytics.adapterKey: no tracker "${adapterKey}" is installed`);
  return [...(chosen?.(config) ?? []), ...metaTrackers(config), ...backendTrackers(config)];
}
