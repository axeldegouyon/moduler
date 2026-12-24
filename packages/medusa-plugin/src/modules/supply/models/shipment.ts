import { model } from "@medusajs/framework/utils";
import { SupplierOrder } from "./supplier-order";

/** A parcel of a supplier order. */
export const Shipment = model
  .define("shipment", {
    id: model.id({ prefix: "shipmt" }).primaryKey(),
    supplier_order: model.belongsTo(() => SupplierOrder, { mappedBy: "shipments" }),
    carrier: model.text(),
    tracking_number: model.text(),
    tracking_url: model.text().nullable(),
    shipped_at: model.dateTime().nullable(),
    delivered_at: model.dateTime().nullable(),
  })
  .indexes([{ on: ["supplier_order_id", "tracking_number"], unique: true }]);
