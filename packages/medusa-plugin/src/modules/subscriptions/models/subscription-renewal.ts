import { model } from "@medusajs/framework/utils";
import { Subscription } from "./subscription";

/** One renewal of a subscription, with its charge and its order. */
export const SubscriptionRenewal = model
  .define("subscription_renewal", {
    id: model.id({ prefix: "renewal" }).primaryKey(),
    subscription: model.belongsTo(() => Subscription, { mappedBy: "renewals" }),
    renewal_on: model.text(),
    order_id: model.text().unique().nullable(),
    status: model.enum(["PENDING", "PAID", "SKIPPED", "POSTPONED", "FAILED"]).default("PENDING"),
    amount: model.bigNumber(),
    currency_code: model.text(),
    notified_at: model.dateTime().nullable(),
    attempts: model.number().default(0),
    next_attempt_at: model.dateTime().nullable(),
    last_error: model.text().nullable(),
  })
  .indexes([{ on: ["subscription_id", "renewal_on"], unique: true }]);
