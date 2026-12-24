import { model } from "@medusajs/framework/utils";
import { SupplierProduct } from "./supplier-product";
import { SupplierShippingMethod } from "./supplier-shipping-method";

/** A supplier that fulfills orders. */
export const Supplier = model.define("supplier", {
  id: model.id({ prefix: "sup" }).primaryKey(),
  name: model.text(),
  adapter_key: model.text().unique(),
  ship_from_country: model.text(),
  is_active: model.boolean().default(true),
  products: model.hasMany(() => SupplierProduct, { mappedBy: "supplier" }),
  shipping_methods: model.hasMany(() => SupplierShippingMethod, { mappedBy: "supplier" }),
});
