import { model } from "@medusajs/framework/utils";

/** A single-use promotion issued to one recipient. */
export const IssuedCoupon = model.define("issued_coupon", {
  promotion_id: model.text().primaryKey(),
  recipient_email: model.text().index(),
  reason: model.text(),
  expires_at: model.dateTime(),
  redeemed_at: model.dateTime().nullable(),
});
