import { model } from "@medusajs/framework/utils";

/** A single-use invitation to review an order. */
export const ReviewInvite = model.define("review_invite", {
  id: model.id({ prefix: "rvinv" }).primaryKey(),
  order_id: model.text().unique(),
  token_hash: model.text().unique(),
  expires_at: model.dateTime(),
  used_at: model.dateTime().nullable(),
});
