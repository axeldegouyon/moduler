import { model } from "@medusajs/framework/utils";
import { EventDelivery } from "./event-delivery";

/** An outgoing webhook destination. */
export const WebhookEndpoint = model.define("webhook_endpoint", {
  id: model.id({ prefix: "whend" }).primaryKey(),
  url: model.text(),
  event_types: model.array(),
  purpose: model.enum(["OPERATIONS", "MARKETING"]),
  secret_encrypted: model.text(),
  is_active: model.boolean().default(true),
  consecutive_failures: model.number().default(0),
  updated_by: model.text(),
  deliveries: model.hasMany(() => EventDelivery, { mappedBy: "endpoint" }),
});
