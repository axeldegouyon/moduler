import { model } from "@medusajs/framework/utils";
import { InvoiceVatLine } from "./invoice-vat-line";

/**
 * An invoice or a credit note, with everything it says. The database refuses to change one: a
 * mistake is corrected by a credit note.
 */
export const Invoice = model
  .define("invoice", {
    id: model.id({ prefix: "inv" }).primaryKey(),
    type: model.enum(["INVOICE", "CREDIT_NOTE"]),
    year: model.number(),
    sequence: model.number(),
    number: model.text(),
    issued_on: model.text(),
    order_id: model.text(),
    /** What it answers to, so that nothing is issued twice: the order, a refund, a request. */
    source: model.text(),
    reason: model.enum(["ORDER", "REFUND", "CANCELLATION", "CORRECTION"]),
    /** The invoice that a credit note corrects. */
    corrected_id: model.text().nullable(),
    currency_code: model.text(),
    /** Where the order is delivered, which decides its VAT. */
    country_code: model.text(),
    total: model.bigNumber(),
    /** The seller, the buyer, the items and the words, as they are on the document. */
    content: model.json(),
    issued_by: model.text().nullable(),
    vat_lines: model.hasMany(() => InvoiceVatLine, { mappedBy: "invoice" }),
  })
  .cascades({ delete: ["vat_lines"] })
  .indexes([
    { on: ["type", "year", "sequence"], unique: true },
    { on: ["number"], unique: true },
    { on: ["source"], unique: true },
    { on: ["order_id"] },
    { on: ["issued_on"] },
  ]);
