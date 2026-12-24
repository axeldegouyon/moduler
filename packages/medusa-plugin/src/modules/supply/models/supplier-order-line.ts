import { model } from "@medusajs/framework/utils";
import { SupplierOrder } from "./supplier-order";
import { SupplierProduct } from "./supplier-product";

/** A supplier product sent for an order line; a bundle has one row per component. */
export const SupplierOrderLine = model
  .define("supplier_order_line", {
    id: model.id({ prefix: "supline" }).primaryKey(),
    supplier_order: model.belongsTo(() => SupplierOrder, { mappedBy: "lines" }),
    supplier_product: model.belongsTo(() => SupplierProduct, { mappedBy: "order_lines" }),
    order_line_item_id: model.text(),
    quantity: model.number(),
    unit_cost: model.bigNumber(),
    currency_code: model.text(),
  })
  .indexes([
    { on: ["supplier_order_id", "order_line_item_id", "supplier_product_id"], unique: true },
  ]);
