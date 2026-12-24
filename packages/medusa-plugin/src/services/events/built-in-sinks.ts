import type { EventName } from "@moduler/config";
import { META_EVENTS } from "../../adapters/meta-capi-sink";
import type { AnalyticsSink } from "./ports";

/** The sinks a store enables through its config. */
export type BuiltInSinks = Readonly<Partial<Record<"dittofeed" | "meta" | "email", AnalyticsSink>>>;

/** Events that are followed by a transactional email. */
export const EMAIL_EVENTS = [
  "order.placed",
  "order.stage_changed",
  "order.refunded",
  "order.withdrawn",
] as const satisfies readonly EventName[];

/** Events a sink accepts; a sink that is not listed accepts them all. */
export const SINK_EVENTS: Partial<Record<keyof BuiltInSinks, readonly EventName[]>> = {
  meta: Object.keys(META_EVENTS) as EventName[],
  email: EMAIL_EVENTS,
};
