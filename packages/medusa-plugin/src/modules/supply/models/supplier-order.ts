import { model } from "@medusajs/framework/utils";
import { FULFILMENT_STAGES } from "@modulerjs/config";
import { HANDOFF_STATUSES } from "../domain/handoff-status";
import { OrderStageEvent } from "./order-stage-event";
import { Shipment } from "./shipment";
import { SupplierOrderLine } from "./supplier-order-line";
import { SupplierShippingMethod } from "./supplier-shipping-method";

/** The part of an order handed off to one supplier. */
export const SupplierOrder = model
  .define("supplier_order", {
    id: model.id({ prefix: "suporder" }).primaryKey(),
    order_id: model.text().index(),
    shipping_method: model.belongsTo(() => SupplierShippingMethod, { mappedBy: "orders" }),
    handoff_status: model.enum([...HANDOFF_STATUSES]).default("PENDING"),
    stage: model.enum([...FULFILMENT_STAGES]).nullable(),
    supplier_status: model.text().nullable(),
    on_hold: model.boolean().default(false),
    hold_reason: model.text().nullable(),
    shipping_cost: model.bigNumber(),
    currency_code: model.text(),
    estimated_delivery_from: model.text(),
    estimated_delivery_to: model.text(),
    planned_delivery_at: model.dateTime().nullable(),
    idempotency_key: model.text().unique(),
    supplier_ref: model.text().nullable(),
    attempts: model.number().default(0),
    last_error: model.text().nullable(),
    submitted_at: model.dateTime().nullable(),
    /** When the operators were last told that the order waits for them. */
    alerted_at: model.dateTime().nullable(),
    lines: model.hasMany(() => SupplierOrderLine, { mappedBy: "supplier_order" }),
    stage_events: model.hasMany(() => OrderStageEvent, { mappedBy: "supplier_order" }),
    shipments: model.hasMany(() => Shipment, { mappedBy: "supplier_order" }),
  })
  .cascades({ delete: ["lines", "stage_events", "shipments"] });
