import { model } from "@medusajs/framework/utils";

/** A webhook received from a supplier or a payment provider, without its content. */
export const InboundWebhook = model
  .define("inbound_webhook", {
    id: model.id({ prefix: "whin" }).primaryKey(),
    source: model.text(),
    external_event_id: model.text(),
    received_at: model.dateTime(),
    processed_at: model.dateTime().nullable(),
  })
  .indexes([{ on: ["source", "external_event_id"], unique: true }]);
