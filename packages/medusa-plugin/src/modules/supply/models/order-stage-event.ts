import { model } from "@medusajs/framework/utils";
import { FULFILMENT_STAGES } from "@modulerjs/config";
import { SupplierOrder } from "./supplier-order";

/** A stage reached by a supplier order. */
export const OrderStageEvent = model
  .define("order_stage_event", {
    id: model.id({ prefix: "stageev" }).primaryKey(),
    supplier_order: model.belongsTo(() => SupplierOrder, { mappedBy: "stage_events" }),
    stage: model.enum([...FULFILMENT_STAGES]),
    supplier_status: model.text().nullable(),
    source: model.enum(["callback", "poll", "operator"]),
    recorded_by: model.text().nullable(),
    occurred_at: model.dateTime(),
  })
  .indexes([{ on: ["supplier_order_id", "stage"], unique: true }]);
