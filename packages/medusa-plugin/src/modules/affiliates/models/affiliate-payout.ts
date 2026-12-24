import { model } from "@medusajs/framework/utils";
import { Affiliate } from "./affiliate";
import { CommissionEntry } from "./commission-entry";

/** A payment made to an affiliate, covering one or more commissions. */
export const AffiliatePayout = model.define("affiliate_payout", {
  id: model.id({ prefix: "payout" }).primaryKey(),
  affiliate: model.belongsTo(() => Affiliate, { mappedBy: "payouts" }),
  provider: model.enum(["MANUAL", "PAYPAL", "STRIPE"]),
  amount: model.bigNumber(),
  currency_code: model.text(),
  status: model.enum(["PENDING", "APPROVED", "SENT", "PAID", "FAILED"]).default("PENDING"),
  idempotency_key: model.text().unique(),
  provider_ref: model.text().index().nullable(),
  failure_reason: model.text().nullable(),
  approved_by: model.text().nullable(),
  approved_at: model.dateTime().nullable(),
  paid_at: model.dateTime().nullable(),
  commissions: model.hasMany(() => CommissionEntry, { mappedBy: "payout" }),
});
