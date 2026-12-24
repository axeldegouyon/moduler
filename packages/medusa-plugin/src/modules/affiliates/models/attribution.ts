import { model } from "@medusajs/framework/utils";

/** The affiliate who referred a cart. */
export const CartAttribution = model.define("cart_attribution", {
  cart_id: model.text().primaryKey(),
  affiliate_id: model.text(),
  source: model.enum(["CODE", "LINK"]),
  captured_at: model.dateTime(),
});

/** The affiliate credited for an order. */
export const OrderAttribution = model.define("order_attribution", {
  order_id: model.text().primaryKey(),
  affiliate_id: model.text().index(),
  source: model.enum(["CODE", "LINK"]),
  attributed_at: model.dateTime(),
});
