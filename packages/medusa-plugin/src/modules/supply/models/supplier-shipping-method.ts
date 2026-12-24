import { model } from "@medusajs/framework/utils";
import { ShippingRate } from "./shipping-rate";
import { Supplier } from "./supplier";
import { SupplierOrder } from "./supplier-order";

/** A shipping method offered by a supplier. */
export const SupplierShippingMethod = model
  .define("supplier_shipping_method", {
    id: model.id({ prefix: "supship" }).primaryKey(),
    supplier: model.belongsTo(() => Supplier, { mappedBy: "shipping_methods" }),
    supplier_code: model.text(),
    name: model.text(),
    is_active: model.boolean().default(true),
    rates: model.hasMany(() => ShippingRate, { mappedBy: "shipping_method" }),
    orders: model.hasMany(() => SupplierOrder, { mappedBy: "shipping_method" }),
  })
  .indexes([{ on: ["supplier_id", "supplier_code"], unique: true }]);
