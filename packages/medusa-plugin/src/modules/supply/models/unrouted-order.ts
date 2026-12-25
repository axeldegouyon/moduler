import { model } from "@medusajs/framework/utils";

/**
 * A placed order that has no supplier order yet. The row is written with the order and deleted
 * once the order is routed or cancelled, so a paid order is never forgotten.
 */
export const UnroutedOrder = model.define("unrouted_order", {
  order_id: model.text().primaryKey(),
  attempts: model.number().default(0),
  next_attempt_at: model.dateTime().index(),
  last_error: model.text().nullable(),
  /** When the operators were last told, so that one failure is not one alert per attempt. */
  alerted_at: model.dateTime().nullable(),
});
