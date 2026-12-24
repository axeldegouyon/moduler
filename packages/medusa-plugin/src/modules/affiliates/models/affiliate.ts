import { model } from "@medusajs/framework/utils";
import { AffiliatePayout } from "./affiliate-payout";
import { AffiliatePromotion } from "./affiliate-promotion";
import { CommissionEntry } from "./commission-entry";

/** A creator who earns commissions. */
export const Affiliate = model.define("affiliate", {
  id: model.id({ prefix: "aff" }).primaryKey(),
  handle: model.text().unique(),
  display_name: model.text(),
  contact_email: model.text().unique(),
  commission_rate: model.float(),
  status: model.enum(["ACTIVE", "PAUSED", "CLOSED"]).default("ACTIVE"),
  payout_provider: model.enum(["PAYPAL", "STRIPE"]).nullable(),
  payout_account: model.text().nullable(),
  payout_ready_at: model.dateTime().nullable(),
  promotions: model.hasMany(() => AffiliatePromotion, { mappedBy: "affiliate" }),
  commissions: model.hasMany(() => CommissionEntry, { mappedBy: "affiliate" }),
  payouts: model.hasMany(() => AffiliatePayout, { mappedBy: "affiliate" }),
});
