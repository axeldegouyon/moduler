import { model } from "@medusajs/framework/utils";
import { Supplier } from "./supplier";
import { SupplierOrderLine } from "./supplier-order-line";

/** A variant as offered by one supplier. */
export const SupplierProduct = model
  .define("supplier_product", {
    id: model.id({ prefix: "suprod" }).primaryKey(),
    supplier: model.belongsTo(() => Supplier, { mappedBy: "products" }),
    variant_id: model.text(),
    supplier_sku: model.text(),
    unit_cost: model.bigNumber(),
    currency_code: model.text(),
    stock_qty: model.number().nullable(),
    synced_at: model.dateTime().nullable(),
    order_lines: model.hasMany(() => SupplierOrderLine, { mappedBy: "supplier_product" }),
  })
  .indexes([{ on: ["supplier_id", "variant_id"], unique: true }]);
