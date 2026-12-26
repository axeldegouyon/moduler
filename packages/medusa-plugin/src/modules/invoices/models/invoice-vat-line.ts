import { model } from "@medusajs/framework/utils";
import { Invoice } from "./invoice";

/** The amounts of an invoice at one VAT rate. Those of a credit note are positive too. */
export const InvoiceVatLine = model
  .define("invoice_vat_line", {
    id: model.id({ prefix: "invvat" }).primaryKey(),
    invoice: model.belongsTo(() => Invoice, { mappedBy: "vat_lines" }),
    /** In percent. */
    rate: model.float(),
    net_amount: model.bigNumber(),
    vat_amount: model.bigNumber(),
  })
  .indexes([{ on: ["invoice_id", "rate"], unique: true }]);
