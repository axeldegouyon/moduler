import { model } from "@medusajs/framework/utils";
import { WithdrawalStatementLine } from "./withdrawal-statement-line";

/** A customer's withdrawal from an order, kept as legal proof. */
export const WithdrawalStatement = model
  .define("withdrawal_statement", {
    id: model.id({ prefix: "wdraw" }).primaryKey(),
    order_id: model.text().index(),
    customer_name: model.text(),
    confirmation_email: model.text(),
    submitted_at: model.dateTime(),
    acknowledged_at: model.dateTime().nullable(),
    lines: model.hasMany(() => WithdrawalStatementLine, { mappedBy: "withdrawal_statement" }),
  })
  .cascades({ delete: ["lines"] });
