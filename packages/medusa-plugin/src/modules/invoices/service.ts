import type { Context, InferTypeOf } from "@medusajs/framework/types";
import {
  InjectTransactionManager,
  MedusaContext,
  MedusaError,
  MedusaService,
} from "@medusajs/framework/utils";
import { cents } from "../../lib/money";
import { lockKey, sql } from "../../lib/sql";
import { Invoice, InvoiceSeries, InvoiceVatLine } from "./models";
import { remainingVat, spreadCredit, type VatAmounts, vatByRate } from "./vat";

export type InvoiceRecord = InferTypeOf<typeof Invoice>;
export type InvoiceType = InvoiceRecord["type"];

/** Someone named on a document. */
export interface InvoiceParty {
  name: string;
  /** The lines of the address. */
  address: string[];
  email?: string;
  registrationNumber?: string;
  vatNumber?: string;
}

/** An item of a document, or its shipping. */
export interface InvoiceItem {
  title: string;
  isShipping?: boolean;
  quantity: number;
  /** In percent. */
  rate: number;
  /** After the discount, VAT included. */
  gross: number;
  /** The part of the price that was taken off, VAT included. */
  discount: number;
}

/** Everything a document says that is not an amount of VAT. */
export interface InvoiceContent {
  locale: string;
  orderNumber: number;
  orderedOn: string;
  storeName: string;
  seller: InvoiceParty;
  buyer: InvoiceParty;
  /** Where the parcel goes, when it is not the address of the buyer. */
  deliveredTo?: InvoiceParty;
  items: InvoiceItem[];
  notes?: string;
  /** The invoice a credit note corrects. */
  corrects?: { number: string; issuedOn: string };
  /** What an operator wrote about a correction. */
  comment?: string;
}

export interface InvoiceInput {
  orderId: string;
  currencyCode: string;
  countryCode: string;
  content: InvoiceContent;
}

export interface CreditInput {
  orderId: string;
  /** Repeating the same source gives the same credit note. */
  source: string;
  reason: "REFUND" | "CANCELLATION" | "CORRECTION";
  /** VAT included; everything that is left by default. */
  amount?: number;
  comment?: string;
  issuedBy?: string;
}

/** The VAT of a country at a rate, over a period. */
export interface VatTotal {
  country_code: string;
  rate: number;
  currency_code: string;
  invoiced_net: number;
  invoiced_vat: number;
  credited_net: number;
  credited_vat: number;
}

const PREFIX: Readonly<Record<InvoiceType, string>> = { INVOICE: "", CREDIT_NOTE: "CN-" };

/** Invoices and credit notes, numbered without a gap, that nothing can change. */
export default class InvoicesModuleService extends MedusaService({
  Invoice,
  InvoiceSeries,
  InvoiceVatLine,
}) {
  /**
   * Issue the invoice of an order, once.
   *
   * @param input The order, and what its invoice says.
   * @param timeZone Where the store keeps its accounts.
   * @param sharedContext Medusa's transaction context.
   * @returns The invoice, the first one when it is asked for again.
   */
  @InjectTransactionManager()
  async issueInvoice(
    input: InvoiceInput,
    timeZone: string,
    @MedusaContext() sharedContext: Context = {},
  ): Promise<InvoiceRecord> {
    await lockKey(sharedContext, `invoices:${input.orderId}`);
    const [issued] = await this.ofSource(`order:${input.orderId}`, sharedContext);
    if (issued) return issued;
    return this.write(
      {
        ...input,
        type: "INVOICE",
        source: `order:${input.orderId}`,
        reason: "ORDER",
        vat: vatByRate(input.content.items),
      },
      timeZone,
      sharedContext,
    );
  }

  /**
   * Give back a part of an invoice, or all that is left of it, with a credit note.
   *
   * @param input The order, the reason and the amount.
   * @param timeZone Where the store keeps its accounts.
   * @param sharedContext Medusa's transaction context.
   * @returns The credit note, the first one when it is asked for again; null when the order has no
   *   invoice, or when nothing is left to credit.
   * @throws {MedusaError} If a correction is higher than what is left.
   */
  @InjectTransactionManager()
  async issueCreditNote(
    input: CreditInput,
    timeZone: string,
    @MedusaContext() sharedContext: Context = {},
  ): Promise<InvoiceRecord | null> {
    await lockKey(sharedContext, `invoices:${input.orderId}`);
    const [issued] = await this.ofSource(input.source, sharedContext);
    if (issued) return issued;
    const documents = await this.listInvoices(
      { order_id: input.orderId },
      { relations: ["vat_lines"] },
      sharedContext,
    );
    const invoice = documents.find(({ type }) => type === "INVOICE");
    if (!invoice) return null;
    const amounts = (rows: typeof documents) => rows.flatMap(vatOf);
    const remaining = remainingVat(
      vatOf(invoice),
      amounts(documents.filter(({ type }) => type === "CREDIT_NOTE")),
    );
    const left = cents(remaining.reduce((sum, { net, vat }) => sum + net + vat, 0));
    // A refund has already happened, so it is credited as far as the invoice goes.
    if (input.reason === "CORRECTION" && (input.amount ?? 0) > left) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        `Only ${left} ${invoice.currency_code.toUpperCase()} of the invoice can still be credited`,
      );
    }
    const vat = spreadCredit(input.amount ?? left, remaining);
    if (vat.length === 0) return null;
    const content = invoice.content as unknown as InvoiceContent;
    return this.write(
      {
        orderId: input.orderId,
        type: "CREDIT_NOTE",
        source: input.source,
        reason: input.reason,
        correctedId: invoice.id,
        issuedBy: input.issuedBy,
        currencyCode: invoice.currency_code,
        countryCode: invoice.country_code,
        vat,
        content: {
          ...content,
          items: [],
          corrects: { number: invoice.number, issuedOn: invoice.issued_on },
          ...(input.comment && { comment: input.comment }),
        },
      },
      timeZone,
      sharedContext,
    );
  }

  /**
   * Add up the VAT of a period.
   *
   * @param from The first day.
   * @param to The last day.
   * @param sharedContext Medusa's transaction context.
   * @returns One line per country, rate and currency.
   */
  @InjectTransactionManager()
  async vatTotals(
    from: string,
    to: string,
    @MedusaContext() sharedContext: Context = {},
  ): Promise<VatTotal[]> {
    const rows = await sql<Record<keyof VatTotal, string>[]>(
      sharedContext,
      `select i.country_code, i.currency_code, v.rate,
              coalesce(sum(v.net_amount) filter (where i.type = 'INVOICE'), 0) as invoiced_net,
              coalesce(sum(v.vat_amount) filter (where i.type = 'INVOICE'), 0) as invoiced_vat,
              coalesce(sum(v.net_amount) filter (where i.type = 'CREDIT_NOTE'), 0) as credited_net,
              coalesce(sum(v.vat_amount) filter (where i.type = 'CREDIT_NOTE'), 0) as credited_vat
       from invoice i join invoice_vat_line v on v.invoice_id = i.id
       where i.issued_on between ? and ? and i.deleted_at is null
       group by i.country_code, i.currency_code, v.rate
       order by i.country_code, i.currency_code, v.rate`,
      [from, to],
    );
    return rows.map(({ country_code, currency_code, ...amounts }) => ({
      country_code,
      currency_code,
      rate: Number(amounts.rate),
      invoiced_net: Number(amounts.invoiced_net),
      invoiced_vat: Number(amounts.invoiced_vat),
      credited_net: Number(amounts.credited_net),
      credited_vat: Number(amounts.credited_vat),
    }));
  }

  /** @param source What a document answers to. @param context The transaction. @returns It. */
  private ofSource(source: string, context: Context) {
    return this.listInvoices({ source }, { relations: ["vat_lines"] }, context);
  }

  /**
   * Give a document the next number of its series, and store it. Both are in one transaction, so
   * a document that fails gives its number back.
   *
   * @param input The document.
   * @param timeZone Where the store keeps its accounts.
   * @param sharedContext The running transaction.
   * @returns The document.
   */
  private async write(
    input: InvoiceInput & {
      type: InvoiceType;
      source: string;
      reason: InvoiceRecord["reason"];
      correctedId?: string;
      issuedBy?: string;
      vat: VatAmounts[];
    },
    timeZone: string,
    sharedContext: Context,
  ): Promise<InvoiceRecord> {
    const { type, vat } = input;
    await lockKey(sharedContext, `invoice-series:${type}`);
    // The day is read once the series is locked, so that the numbers follow the dates.
    const today = dayIn(timeZone, new Date());
    const [last] = await this.listInvoices(
      { type },
      { select: ["issued_on"], order: { year: "DESC", sequence: "DESC" }, take: 1 },
      sharedContext,
    );
    const issuedOn = last && last.issued_on > today ? last.issued_on : today;
    const year = Number(issuedOn.slice(0, 4));
    const [{ last_sequence: sequence }] = await sql<[{ last_sequence: number }]>(
      sharedContext,
      `insert into invoice_series (id, type, year, last_sequence) values (?, ?, ?, 1)
       on conflict (type, year) where deleted_at is null
       do update set last_sequence = invoice_series.last_sequence + 1, updated_at = now()
       returning last_sequence`,
      [`invser_${type}_${year}`, type, year],
    );
    const invoice = await this.createInvoices(
      {
        type,
        year,
        sequence,
        number: `${PREFIX[type]}${year}-${String(sequence).padStart(6, "0")}`,
        issued_on: issuedOn,
        order_id: input.orderId,
        source: input.source,
        reason: input.reason,
        corrected_id: input.correctedId,
        currency_code: input.currencyCode,
        country_code: input.countryCode,
        total: cents(vat.reduce((sum, line) => sum + line.net + line.vat, 0)),
        content: input.content as unknown as Record<string, unknown>,
        issued_by: input.issuedBy,
      },
      sharedContext,
    );
    await this.createInvoiceVatLines(
      vat.map(({ rate, net, vat: amount }) => ({
        invoice_id: invoice.id,
        rate,
        net_amount: net,
        vat_amount: amount,
      })),
      sharedContext,
    );
    return this.retrieveInvoice(invoice.id, { relations: ["vat_lines"] }, sharedContext);
  }
}

/** @param invoice A document. @returns Its amounts by rate, lowest rate first. */
export function vatOf(invoice: Pick<InvoiceRecord, "vat_lines">): VatAmounts[] {
  return invoice.vat_lines
    .map(({ rate, net_amount, vat_amount }) => ({
      rate,
      net: Number(net_amount),
      vat: Number(vat_amount),
    }))
    .sort((a, b) => a.rate - b.rate);
}

/** @param timeZone A time zone. @param time A time. @returns The day there, as `YYYY-MM-DD`. */
export function dayIn(timeZone: string, time: Date): string {
  // The Swedish format is the ISO one.
  return new Intl.DateTimeFormat("sv-SE", { timeZone, dateStyle: "short" }).format(time);
}
