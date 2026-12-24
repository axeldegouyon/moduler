import { model } from "@medusajs/framework/utils";
import { EventDelivery } from "./event-delivery";

/** A commerce event to deliver. */
export const EventOutbox = model
  .define("event_outbox", {
    event_id: model.text().primaryKey(),
    name: model.text(),
    schema_version: model.number(),
    subject_id: model.text().index(),
    customer_id: model.text().index().nullable(),
    properties: model.json(),
    /** The browser, which Meta requires; kept only with marketing consent. */
    user_agent: model.text().nullable(),
    occurred_at: model.dateTime(),
    deliveries: model.hasMany(() => EventDelivery, { mappedBy: "event" }),
  })
  .cascades({ delete: ["deliveries"] });
