import { model } from "@medusajs/framework/utils";

/** A claim about a product, in one locale; shown to customers once approved. */
export const ApprovedClaim = model.define("approved_claim", {
  id: model.id({ prefix: "claim" }).primaryKey(),
  product_id: model.text().index(),
  locale: model.text(),
  claim_text: model.text(),
  evidence_ref: model.text().nullable(),
  approved_by: model.text().nullable(),
  approved_at: model.dateTime().nullable(),
});
