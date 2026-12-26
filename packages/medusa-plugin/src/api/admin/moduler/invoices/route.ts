import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "zod";
import { actorId, idText, parseInput, shortText } from "../../../../lib/http";
import type { InvoiceRecord } from "../../../../modules/invoices/service";
import { getRuntime } from "../../../../runtime";

const listSchema = z.object({
  order_id: idText.optional(),
  text: z.string().trim().max(200).optional(),
  outcome: z.enum(["INVOICE", "CREDIT_NOTE"]).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

const correctionSchema = z.strictObject({
  order_id: idText,
  amount: z.coerce.number().positive().multipleOf(0.01),
  comment: shortText,
  /** Made by the form, so that sending it twice corrects once. */
  key: idText,
});

/** @param invoice A document. @returns What a list shows of it. */
function describe({ content, ...invoice }: InvoiceRecord) {
  const { orderNumber, buyer } = content as { orderNumber: number; buyer: { name: string } };
  return {
    id: invoice.id,
    type: invoice.type,
    number: invoice.number,
    issued_on: invoice.issued_on,
    order_id: invoice.order_id,
    order_number: orderNumber,
    buyer: buyer.name,
    country_code: invoice.country_code,
    currency_code: invoice.currency_code,
    total: Number(invoice.total),
    reason: invoice.reason,
  };
}

/** List the invoices and credit notes, newest first. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { order_id, text, outcome, from, to, limit, offset } = parseInput(listSchema, req.query);
  const { invoiceStore } = await getRuntime(req.scope);
  const [invoices, count] = await invoiceStore.listAndCountInvoices(
    {
      ...(order_id && { order_id }),
      ...(outcome && { type: outcome }),
      ...(text && { number: { $ilike: `%${text.replace(/[\\%_]/g, "\\$&")}%` } }),
      ...((from || to) && {
        issued_on: { ...(from && { $gte: from }), ...(to && { $lte: to }) },
      }),
    } as never,
    { order: { created_at: "DESC" }, take: limit, skip: offset },
  );
  res.json({ invoices: invoices.map(describe), count });
}

/** Correct an invoice with a credit note. It refunds nothing: a refund has its own. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { order_id, ...correction } = parseInput(correctionSchema, req.body);
  const invoice = await (
    await getRuntime(req.scope)
  ).invoices.correct({ ...correction, orderId: order_id, operatorId: actorId(req) });
  res.status(201).json({ invoice: describe(invoice) });
}
