import { model } from "@medusajs/framework/utils";
import { SubscriptionRenewal } from "./subscription-renewal";

/** A variant a customer receives and pays for at a regular interval. */
export const Subscription = model
  .define("subscription", {
    id: model.id({ prefix: "subs" }).primaryKey(),
    customer_id: model.text().index(),
    variant_id: model.text(),
    shipping_method_id: model.text(),
    shipping_address_id: model.text(),
    payment_method_ref: model.text(),
    quantity: model.number(),
    interval_days: model.number(),
    next_renewal_on: model.text(),
    amount: model.bigNumber(),
    currency_code: model.text(),
    status: model.enum(["ACTIVE", "PAUSED", "CANCELLED"]).default("ACTIVE"),
    /** The next delivery is the last one, because the store no longer offers this subscription. */
    is_ending: model.boolean().default(false),
    mandate_text: model.text(),
    mandate_version: model.text(),
    mandate_at: model.dateTime(),
    cancelled_at: model.dateTime().nullable(),
    renewals: model.hasMany(() => SubscriptionRenewal, { mappedBy: "subscription" }),
  })
  .indexes([{ on: ["status", "next_renewal_on"] }]);
