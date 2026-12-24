import { model } from "@medusajs/framework/utils";
import { DELIVERY_STATUSES } from "../domain/delivery";
import { EventOutbox } from "./event-outbox";
import { WebhookEndpoint } from "./webhook-endpoint";

/** The delivery of one event to one sink. */
export const EventDelivery = model
  .define("event_delivery", {
    id: model.id({ prefix: "evdel" }).primaryKey(),
    event: model.belongsTo(() => EventOutbox, { mappedBy: "deliveries" }),
    sink: model.text(),
    endpoint: model.belongsTo(() => WebhookEndpoint, { mappedBy: "deliveries" }).nullable(),
    status: model.enum([...DELIVERY_STATUSES]).default("PENDING"),
    attempts: model.number().default(0),
    next_attempt_at: model.dateTime().nullable(),
    response_code: model.number().nullable(),
    sent_at: model.dateTime().nullable(),
  })
  .indexes([
    // PostgreSQL treats nulls as distinct, so built-in sinks need their own unique index.
    { on: ["event_id", "sink"], unique: true, where: "endpoint_id IS NULL" },
    { on: ["event_id", "sink", "endpoint_id"], unique: true, where: "endpoint_id IS NOT NULL" },
    { on: ["next_attempt_at"], where: "status = 'PENDING'" },
  ]);
