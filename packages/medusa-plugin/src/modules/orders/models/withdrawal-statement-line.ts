import { model } from "@medusajs/framework/utils";
import { WithdrawalStatement } from "./withdrawal-statement";

/** An order line and the quantity withdrawn. */
export const WithdrawalStatementLine = model
  .define("withdrawal_statement_line", {
    id: model.id({ prefix: "wdline" }).primaryKey(),
    withdrawal_statement: model.belongsTo(() => WithdrawalStatement, { mappedBy: "lines" }),
    order_line_item_id: model.text(),
    quantity: model.number(),
  })
  .indexes([{ on: ["withdrawal_statement_id", "order_line_item_id"], unique: true }]);
