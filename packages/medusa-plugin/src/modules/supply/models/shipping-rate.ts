import { model } from "@medusajs/framework/utils";
import { SupplierShippingMethod } from "./supplier-shipping-method";

/** The price of a shipping method for one country and weight range. */
export const ShippingRate = model
  .define("shipping_rate", {
    id: model.id({ prefix: "shrate" }).primaryKey(),
    shipping_method: model.belongsTo(() => SupplierShippingMethod, { mappedBy: "rates" }),
    country_code: model.text(),
    weight_from_g: model.number(),
    weight_to_g: model.number(),
    cost_amount: model.bigNumber(),
    currency_code: model.text(),
    handling_days_min: model.number(),
    handling_days_max: model.number(),
    transit_days_min: model.number(),
    transit_days_max: model.number(),
    synced_at: model.dateTime(),
  })
  .indexes([{ on: ["shipping_method_id", "country_code", "weight_from_g"], unique: true }]);
