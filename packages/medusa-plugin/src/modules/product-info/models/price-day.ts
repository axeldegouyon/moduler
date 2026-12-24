import { model } from "@medusajs/framework/utils";

/** The lowest price a variant was offered at on one day, to compute the Omnibus reference. */
export const PriceDay = model
  .define("price_day", {
    id: model.id({ prefix: "prday" }).primaryKey(),
    variant_id: model.text(),
    currency_code: model.text(),
    day: model.text(),
    amount: model.bigNumber(),
    on_sale: model.boolean(),
  })
  .indexes([{ on: ["variant_id", "currency_code", "day"], unique: true }]);
