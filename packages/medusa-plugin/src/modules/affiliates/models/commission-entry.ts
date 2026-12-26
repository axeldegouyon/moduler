import { model } from "@medusajs/framework/utils";
import { Affiliate } from "./affiliate";
import { AffiliatePayout } from "./affiliate-payout";

/** A commission owed for an order, or its reversal when a refund comes after payment. */
export const CommissionEntry = model
  .define("commission_entry", {
    id: model.id({ prefix: "comm" }).primaryKey(),
    order_id: model.text(),
    affiliate: model.belongsTo(() => Affiliate, { mappedBy: "commissions" }),
    refund_id: model.text().nullable(),
    payout: model.belongsTo(() => AffiliatePayout, { mappedBy: "commissions" }).nullable(),
    base_amount: model.bigNumber(),
    rate: model.float(),
    amount: model.bigNumber(),
    currency_code: model.text(),
    status: model.enum(["PENDING", "APPROVED", "VOIDED", "PAID"]).default("PENDING"),
    approve_after: model.dateTime().nullable(),
    /** Its order is disputed: it is neither approved nor paid before the result. */
    is_held: model.boolean().default(false),
  })
  .indexes([
    { on: ["order_id"], unique: true, where: "refund_id IS NULL" },
    { on: ["order_id", "refund_id"], unique: true, where: "refund_id IS NOT NULL" },
    { on: ["status", "approve_after"] },
  ]);
