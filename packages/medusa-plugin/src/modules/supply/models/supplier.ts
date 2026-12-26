import { model } from "@medusajs/framework/utils";
import { SupplierProduct } from "./supplier-product";
import { SupplierShippingMethod } from "./supplier-shipping-method";

/** A supplier that fulfills orders. New orders go to the active one. */
export const Supplier = model
  .define("supplier", {
    id: model.id({ prefix: "sup" }).primaryKey(),
    name: model.text(),
    /** The connector it is reached with, among those the store installs. */
    adapter_key: model.text(),
    ship_from_country: model.text(),
    /** What the connector needs to know about the account. Never a secret. */
    settings: model.json().default({}),
    is_active: model.boolean().default(false),
    products: model.hasMany(() => SupplierProduct, { mappedBy: "supplier" }),
    shipping_methods: model.hasMany(() => SupplierShippingMethod, { mappedBy: "supplier" }),
  })
  .indexes([{ on: ["is_active"], unique: true, where: "is_active = true and deleted_at is null" }]);
