import { model } from "@medusajs/framework/utils";

/** The last number given in a series: one per type of document and per year. */
export const InvoiceSeries = model
  .define("invoice_series", {
    id: model.id({ prefix: "invser" }).primaryKey(),
    type: model.enum(["INVOICE", "CREDIT_NOTE"]),
    year: model.number(),
    last_sequence: model.number(),
  })
  .indexes([{ on: ["type", "year"], unique: true }]);
