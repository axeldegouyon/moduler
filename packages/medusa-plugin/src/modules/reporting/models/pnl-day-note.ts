import { model } from "@medusajs/framework/utils";

/** The explanation of a day's P&L. */
export const PnlDayNote = model.define("pnl_day_note", {
  day: model.text().primaryKey(),
  cause: model.text(),
  updated_by: model.text(),
});
