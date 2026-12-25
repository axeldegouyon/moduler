"use client";

import type { Tracker, TrackerFactory } from "@modulerjs/config/browser";
import { useEffect } from "react";
import { useStore } from "../client/store.js";
import type { PublicConfig } from "../data/public-config.js";
import { BackendTracker } from "./backend.js";
import { startTrackers } from "./track.js";

/** The trackers a store installs, by the name of their integration. */
export type Trackers = Readonly<Record<string, TrackerFactory>>;

/**
 * Loads the store's measuring tools, each one only once the visitor accepted what it is for.
 *
 * @param props The trackers the store installs; the config says which ones it uses.
 */
export function TrackingScripts({ trackers }: { trackers: Trackers }) {
  const { config } = useStore();
  useEffect(() => startTrackers(createTrackers(config, trackers)), [config, trackers]);
  return null;
}

/** @param config The public config. @param installed The trackers. @returns The ones in use. */
function createTrackers(config: PublicConfig, installed: Trackers): Tracker[] {
  const chosen = config.trackers.flatMap(({ name, settings }) => {
    const create = Object.hasOwn(installed, name) ? installed[name] : undefined;
    if (create) return create(settings as never);
    // Without statistics the store still sells, so the page goes on.
    console.error(`analytics.adapterKeys: the tracker of "${name}" is not installed`);
    return [];
  });
  const { serverPurposes } = config;
  return [...chosen, ...(serverPurposes.length > 0 ? [new BackendTracker(serverPurposes)] : [])];
}
