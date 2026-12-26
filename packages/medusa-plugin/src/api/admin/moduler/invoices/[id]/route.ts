import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { idText, parseInput } from "../../../../../lib/http";
import { getRuntime } from "../../../../../runtime";

/** Download an invoice or a credit note. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { invoices, invoiceStore } = await getRuntime(req.scope);
  const invoice = await invoiceStore.retrieveInvoice(parseInput(idText, req.params.id), {
    relations: ["vat_lines"],
  });
  const { filename, contentType, content } = await invoices.file(invoice);
  res.setHeader("content-type", contentType);
  res.setHeader("content-disposition", `attachment; filename="${filename}"`);
  res.setHeader("cache-control", "private, no-store");
  res.end(Buffer.from(content, "base64"));
}
