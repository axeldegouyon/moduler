import { model } from "@medusajs/framework/utils";
import { Affiliate } from "./affiliate";

/** A creator code belonging to an affiliate. */
export const AffiliatePromotion = model.define("affiliate_promotion", {
  promotion_id: model.text().primaryKey(),
  affiliate: model.belongsTo(() => Affiliate, { mappedBy: "promotions" }),
});
