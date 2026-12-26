import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";
import type { EmailAttachment, StoreConfig } from "@modulerjs/config";
import { cents } from "../../lib/money";
import { runEach } from "../../lib/run-each";
import type InvoicesModuleService from "../../modules/invoices/service";
import {
  dayIn,
  type InvoiceItem,
  type InvoiceParty,
  type InvoiceRecord,
} from "../../modules/invoices/service";
import type { OperatorAlerts } from "../alerts/operator-alerts";
import type { OrderReader, StoreOrder } from "../store/order-reader";
import { renderInvoicePdf } from "./invoice-pdf";

interface Dependencies {
  container: MedusaContainer;
  store: InvoicesModuleService;
  orders: Pick<OrderReader, "read" | "list" | "findIdByPayment">;
  alerts: Pick<OperatorAlerts, "raise">;
  config: Pick<StoreConfig, "identity" | "defaultLocale" | "invoices">;
}

/** The last days are looked at again, for an order or a refund whose event was lost. */
const LOOKBACK_DAYS = 3;
const PAGE = 100;
/** Highest difference between the sum of rounded lines and the total, in the currency. */
const ROUNDING = 0.05;

interface RawAddress {
  first_name?: string | null;
  last_name?: string | null;
  company?: string | null;
  address_1?: string | null;
  address_2?: string | null;
  postal_code?: string | null;
  city?: string | null;
  province?: string | null;
  country_code?: string | null;
}

interface RawLine {
  name?: string;
  product_title?: string | null;
  title?: string;
  variant_title?: string | null;
  quantity?: number;
  total: number;
  discount_total?: number;
  tax_lines?: ({ rate: number } | null)[];
}

const FIELDS = [
  "id",
  // Medusa works out the totals of the lines only when the one of the order is asked for.
  "total",
  "billing_address.*",
  "shipping_address.*",
  "items.*",
  "items.total",
  "items.discount_total",
  "items.tax_lines.rate",
  "shipping_methods.name",
  "shipping_methods.total",
  "shipping_methods.discount_total",
  "shipping_methods.tax_lines.rate",
];

/** Issues the invoices of the orders and the credit notes of their refunds. */
export class Invoices {
  /** @param deps The services it relies on. */
  constructor(private readonly deps: Dependencies) {}

  /**
   * Issue what an order still misses: its invoice, a credit note per refund, and one for the rest
   * when it was cancelled. Repeating it changes nothing.
   *
   * @param orderId The order.
   * @param now The current time.
   * @returns The documents of the order, oldest first.
   */
  async settle(orderId: string, now: Date = new Date()): Promise<InvoiceRecord[]> {
    const { store, orders, config } = this.deps;
    const { timeZone } = config.invoices;
    const order = await orders.read(orderId);
    if (!order) return [];
    const issued = await this.ofOrder(orderId);
    if (issued.length === 0) {
      // An order older than the invoices of the store was billed another way.
      if (order.createdAt < daysBefore(now, LOOKBACK_DAYS)) return [];
      await store.issueInvoice(await this.describe(order), timeZone);
    }
    const sources = new Set(issued.map(({ source }) => source));
    for (const { id, amount } of order.payments.flatMap(({ refunds }) => refunds)) {
      const source = `refund:${id}`;
      if (sources.has(source)) continue;
      await store.issueCreditNote({ orderId, source, reason: "REFUND", amount }, timeZone);
    }
    const cancelled = `cancellation:${orderId}`;
    if (order.status === "canceled" && !sources.has(cancelled)) {
      await store.issueCreditNote({ orderId, source: cancelled, reason: "CANCELLATION" }, timeZone);
    }
    return this.ofOrder(orderId);
  }

  /**
   * Issue what the last days still miss.
   *
   * @param now The current time.
   * @throws {AggregateError} If some orders failed, once the others have been done.
   */
  async catchUp(now: Date = new Date()): Promise<void> {
    const { container, orders, store, alerts } = this.deps;
    const since = daysBefore(now, LOOKBACK_DAYS);
    // Without the time an order needs to be completed, its emails would race with this.
    const until = new Date(now.getTime() - 5 * 60_000);
    const failed: (() => Promise<unknown>)[] = [];
    const attempt = async (orderId: string, number: number | string) => {
      try {
        await this.settle(orderId, now);
      } catch (error) {
        await alerts.raise("invoiceNotIssued", { number });
        failed.push(() => Promise.reject(new Error(`${orderId}: ${(error as Error).message}`)));
      }
    };
    for (let skip = 0; ; skip += PAGE) {
      const page = await orders.list(
        { created_at: { $gte: since, $lt: until } },
        { take: PAGE, skip },
      );
      const known = new Set(
        (
          await store.listInvoices(
            { order_id: page.map(({ id }) => id), type: "INVOICE" },
            { select: ["order_id"], take: PAGE },
          )
        ).map(({ order_id }) => order_id),
      );
      for (const { id, number, status } of page) {
        if (!known.has(id) || status === "canceled") await attempt(id, number);
      }
      if (page.length < PAGE) break;
    }
    const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "refund",
      fields: ["id", "payment.id"],
      filters: { created_at: { $gte: since, $lt: until } } as never,
    });
    const refunds = data as unknown as { id: string; payment?: { id: string } }[];
    const credited = new Set(
      (
        await store.listInvoices(
          { source: refunds.map(({ id }) => `refund:${id}`) },
          { select: ["source"], take: null as never },
        )
      ).map(({ source }) => source),
    );
    for (const { id, payment } of refunds) {
      if (!payment || credited.has(`refund:${id}`)) continue;
      const orderId = await orders.findIdByPayment(payment.id);
      if (orderId) await attempt(orderId, (await orders.read(orderId))?.number ?? orderId);
    }
    await runEach(failed);
  }

  /**
   * Correct an invoice without a refund, for example after a price agreed with the customer.
   *
   * @param input The order, the amount with VAT, why, and a key that a repeated request shares.
   * @returns The credit note.
   * @throws {MedusaError} If the order has no invoice, or less than the amount is left on it.
   */
  async correct(input: {
    orderId: string;
    amount: number;
    comment: string;
    key: string;
    operatorId: string;
  }): Promise<InvoiceRecord> {
    const { store, config } = this.deps;
    const note = await store.issueCreditNote(
      {
        orderId: input.orderId,
        source: `correction:${input.key}`,
        reason: "CORRECTION",
        amount: input.amount,
        comment: input.comment,
        issuedBy: input.operatorId,
      },
      config.invoices.timeZone,
    );
    if (!note) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "The order has no invoice to correct");
    }
    return note;
  }

  /** @param orderId An order. @returns Its documents, oldest first. */
  async ofOrder(orderId: string): Promise<InvoiceRecord[]> {
    return this.deps.store.listInvoices(
      { order_id: orderId },
      { relations: ["vat_lines"], order: { created_at: "ASC" }, take: null as never },
    );
  }

  /** @param invoice A document. @returns Its PDF, as an email carries it. */
  async file(invoice: InvoiceRecord): Promise<EmailAttachment> {
    const pdf = await renderInvoicePdf(invoice);
    return {
      filename: `${invoice.number}.pdf`,
      contentType: "application/pdf",
      content: pdf.toString("base64"),
    };
  }

  /**
   * Write down what the invoice of an order says, from the order and the store as they are now.
   *
   * @param order The order.
   * @returns The invoice.
   * @throws {Error} If its lines do not add up to what the customer pays.
   */
  private async describe(order: StoreOrder) {
    const { container, config } = this.deps;
    const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "order",
      fields: FIELDS,
      filters: { id: order.id },
    });
    const [raw] = data as unknown as {
      billing_address?: RawAddress | null;
      shipping_address?: RawAddress | null;
      items: RawLine[];
      shipping_methods?: RawLine[];
    }[];
    const items = [
      ...raw.items.map((item) => toItem(item)),
      ...(raw.shipping_methods ?? []).map((method) => ({ ...toItem(method), isShipping: true })),
    ].filter(({ isShipping, gross }) => !isShipping || gross > 0);
    const difference = cents(order.total - items.reduce((sum, { gross }) => sum + gross, 0));
    if (!(Math.abs(difference) <= ROUNDING)) {
      throw new Error(`The lines of order ${order.number} do not add up to its total`);
    }
    // Medusa rounds once, on the total; the highest line takes the cent that is left.
    const highest = items.reduce((a, b) => (b.gross > a.gross ? b : a), items[0]!);
    if (difference !== 0) highest.gross = cents(highest.gross + difference);

    const locale = order.locale ?? config.defaultLocale;
    const { name, legalEntity } = config.identity;
    const delivery = raw.shipping_address ? toParty(raw.shipping_address, locale) : undefined;
    const billing = raw.billing_address ? toParty(raw.billing_address, locale) : delivery;
    const buyer = billing?.name || billing?.address.length ? billing : delivery;
    const isElsewhere = delivery && JSON.stringify(delivery) !== JSON.stringify(buyer);
    return {
      orderId: order.id,
      currencyCode: order.currencyCode,
      countryCode: (
        raw.shipping_address?.country_code ||
        raw.billing_address?.country_code ||
        legalEntity.country
      ).toLowerCase(),
      content: {
        locale,
        orderNumber: order.number,
        orderedOn: dayIn(config.invoices.timeZone, order.createdAt),
        storeName: name,
        seller: {
          name: legalEntity.name,
          address: [legalEntity.address],
          email: config.identity.supportEmail,
          registrationNumber: legalEntity.registrationNumber,
          vatNumber: legalEntity.vatNumber,
        },
        buyer: { ...(buyer ?? { name: "", address: [] }), email: order.email || undefined },
        ...(isElsewhere && { deliveredTo: delivery }),
        items,
        notes: config.invoices.notes,
      },
    };
  }
}

/** @param now A time. @param days A number of days. @returns The time that long before. */
function daysBefore(now: Date, days: number): Date {
  return new Date(now.getTime() - days * 86_400_000);
}

/** @param line An item or a shipping method. @returns How it is billed. */
function toItem(line: RawLine): InvoiceItem {
  const title = line.name ?? line.product_title ?? line.title ?? "";
  const variant = line.variant_title && line.variant_title !== title ? line.variant_title : null;
  return {
    title: variant ? `${title} (${variant})` : title,
    quantity: Number(line.quantity ?? 1),
    rate: (line.tax_lines ?? []).reduce((sum, tax) => sum + Number(tax?.rate ?? 0), 0),
    gross: cents(Number(line.total)),
    discount: cents(Number(line.discount_total ?? 0)),
  };
}

/** @param address An address. @param locale The language of the document. @returns Who it names. */
function toParty(address: RawAddress, locale: string): InvoiceParty {
  const person = [address.first_name, address.last_name].filter(Boolean).join(" ");
  const country = address.country_code?.toUpperCase();
  return {
    name: address.company || person,
    address: [
      address.company ? person : null,
      address.address_1,
      address.address_2,
      [address.postal_code, address.city].filter(Boolean).join(" "),
      address.province,
      country && new Intl.DisplayNames(locale, { type: "region" }).of(country),
    ].filter((line): line is string => Boolean(line)),
  };
}
