import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, QueryContext } from "@medusajs/framework/utils";
import type { StoreConfig } from "@modulerjs/config";
import { cents } from "../../lib/money";
import {
  dailyPnl,
  type DailyPnl,
  type DayTotals,
  productEconomics,
  type ProductEconomics,
} from "../../modules/reporting/domain/economics";
import type ReportingModuleService from "../../modules/reporting/service";
import type SupplyModuleService from "../../modules/supply/service";
import type { OrderReader } from "../store/order-reader";
import { regionIds } from "../store/regions";
import type { ShippingQuoteService } from "../supply/shipping-quotes";

export interface VariantEconomics extends ProductEconomics {
  variantId: string;
  /** The variants shipped for this one: itself, or the content of the bundle. */
  componentIds: string[];
  sku: string | null;
  title: string;
}

export interface DayReport extends DailyPnl {
  note: { cause: string; updatedBy: string; updatedAt: Date } | null;
}

interface CatalogVariant {
  id: string;
  sku: string | null;
  title: string;
  weight: number | null;
  product: { title: string };
  calculated_price?: { calculated_amount: number | null } | null;
  inventory_items?: { required_quantity: number; inventory?: { sku: string | null } | null }[];
}

interface Dependencies {
  container: MedusaContainer;
  config: Pick<StoreConfig, "economics" | "regions" | "defaultRegion">;
  supply: SupplyModuleService;
  quotes: Pick<ShippingQuoteService, "averageCosts">;
  orders: Pick<OrderReader, "list">;
  reporting: ReportingModuleService;
}

const PAGE = 200;

/**
 * What each product and each day earn, in the currency of the store's main region.
 * Everything is computed on request, so nothing here can go out of date.
 */
export class UnitEconomics {
  /** @param deps Where prices, costs, orders and ad spend are read. */
  constructor(private readonly deps: Dependencies) {}

  /** The main region. */
  private get region() {
    const { regions, defaultRegion } = this.deps.config;
    return regions.find((region) => region.id === defaultRegion)!;
  }

  /**
   * Compute the margin of every variant that has a price and a supplier cost.
   *
   * @returns The variants, the weakest margin first.
   */
  async listVariants(): Promise<VariantEconomics[]> {
    const { container, supply, quotes, config } = this.deps;
    const { region } = this;
    const [products, ids, shippingCost] = await Promise.all([
      supply.listSupplierProducts({ supplier: { is_active: true } } as never),
      regionIds(container),
      quotes.averageCosts(region.countries, region.currency),
    ]);
    const costs = new Map(products.map((row) => [row.variant_id, Number(row.unit_cost)]));
    const variants = await this.catalog(ids.get(region.id));
    const bySku = new Map(variants.map((variant) => [variant.sku, variant.id]));
    const vat = region.vatRates[region.countries[0]] ?? 0;

    const rows: VariantEconomics[] = [];
    for (const variant of variants) {
      const price = variant.calculated_price?.calculated_amount;
      const parts = partsOf(variant, bySku);
      if (typeof price !== "number" || parts.some((part) => !costs.has(part.variantId))) continue;
      rows.push({
        variantId: variant.id,
        componentIds: parts.map((part) => part.variantId),
        sku: variant.sku,
        title: `${variant.product.title} – ${variant.title}`,
        ...productEconomics(
          {
            price: price / (1 + vat / 100),
            unitCost: parts.reduce(
              (sum, part) => sum + costs.get(part.variantId)! * part.quantity,
              0,
            ),
            shippingCost: shippingCost(variant.weight ?? 0),
          },
          config.economics,
        ),
      });
    }
    return rows.sort((a, b) => a.contributionMarginPercent - b.contributionMarginPercent);
  }

  /**
   * Compute the profit and loss of each day of a period.
   *
   * @param from The first day.
   * @param to The last day.
   * @returns One report per day, the most recent first.
   */
  async listDays(from: string, to: string): Promise<DayReport[]> {
    const { orders, supply, reporting, config } = this.deps;
    const { currency } = this.region;
    const start = new Date(`${from}T00:00:00Z`);
    const end = new Date(Date.parse(`${to}T00:00:00Z`) + 86_400_000);
    const inPeriod = (date: Date) => date >= start && date < end;

    // An older order can still be refunded in the period, which leaves the order itself as it was.
    const all = await orders.list({
      currency_code: currency,
      $or: [
        { created_at: { $gte: start, $lt: end } },
        { id: await this.refundedOrderIds(start, end) },
      ],
    });
    const placed = all.filter((order) => inPeriod(order.createdAt));
    const [supplierOrders, spend, notes] = await Promise.all([
      supply.listSupplierOrders(
        { order_id: placed.map((order) => order.id) },
        { relations: ["lines"] },
      ),
      reporting.listAdSpendDays({ day: { $gte: from, $lte: to }, currency_code: currency }),
      reporting.listPnlDayNotes({ day: { $gte: from, $lte: to } }),
    ]);

    const days = new Map<string, DayTotals>();
    for (let time = start.getTime(); time < end.getTime(); time += 86_400_000) {
      const day = dayOf(new Date(time));
      days.set(day, emptyDay(day));
    }
    const orderDay = new Map(placed.map((order) => [order.id, dayOf(order.createdAt)]));
    for (const order of placed) {
      const paid = order.payments.some((payment) => payment.captured);
      if (!paid) continue;
      const day = days.get(dayOf(order.createdAt))!;
      day.orders += 1;
      day.revenue += order.netTotal;
    }
    for (const order of all) {
      const paid = order.payments
        .filter((payment) => payment.captured)
        .reduce((sum, payment) => sum + payment.amount, 0);
      for (const refund of order.payments.flatMap((payment) => payment.refunds)) {
        const day = days.get(dayOf(refund.createdAt));
        // Refunds include VAT, revenue does not.
        if (day && paid > 0) day.refunds += (refund.amount * order.netTotal) / paid;
      }
    }
    for (const supplierOrder of supplierOrders) {
      if (supplierOrder.stage === "CANCELLED" || supplierOrder.currency_code !== currency) continue;
      const day = days.get(orderDay.get(supplierOrder.order_id)!)!;
      day.shipping += Number(supplierOrder.shipping_cost);
      day.cogs += supplierOrder.lines.reduce(
        (sum, line) => sum + Number(line.unit_cost) * line.quantity,
        0,
      );
    }
    for (const entry of spend) {
      const day = days.get(entry.day)!;
      day.adSpend[entry.channel] = (day.adSpend[entry.channel] ?? 0) + Number(entry.amount);
    }
    return [...days.values()].reverse().map((day) => {
      const note = notes.find((candidate) => candidate.day === day.day);
      return {
        ...dailyPnl(rounded(day), config.economics),
        note: note
          ? { cause: note.cause, updatedBy: note.updated_by, updatedAt: note.updated_at }
          : null,
      };
    });
  }

  /** @param from The first moment. @param to The end. @returns The orders refunded in between. */
  private async refundedOrderIds(from: Date, to: Date): Promise<string[]> {
    const { data } = await this.deps.container.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "refund",
      fields: ["payment.payment_collection.order.id"],
      filters: { created_at: { $gte: from, $lt: to } } as never,
    });
    const refunds = data as unknown as {
      payment?: { payment_collection?: { order?: { id: string } | null } | null } | null;
    }[];
    return [
      ...new Set(refunds.flatMap(({ payment }) => payment?.payment_collection?.order?.id ?? [])),
    ];
  }

  /** @param regionId The main region in Medusa. @returns Every published variant with its price. */
  private async catalog(regionId: string | undefined): Promise<CatalogVariant[]> {
    const query = this.deps.container.resolve(ContainerRegistrationKeys.QUERY);
    const variants: CatalogVariant[] = [];
    for (;;) {
      const { data } = await query.graph({
        entity: "variant",
        fields: [
          "id",
          "sku",
          "title",
          "weight",
          "product.title",
          "calculated_price.*",
          "inventory_items.required_quantity",
          "inventory_items.inventory.sku",
        ],
        filters: { product: { status: "published" } } as never,
        pagination: { take: PAGE, skip: variants.length, order: { id: "ASC" } },
        context: {
          calculated_price: QueryContext({
            currency_code: this.region.currency,
            region_id: regionId,
          }),
        },
      });
      variants.push(...(data as unknown as CatalogVariant[]));
      if (data.length < PAGE) return variants;
    }
  }
}

/** @param variant A variant. @param bySku Variants by SKU. @returns What is shipped for one unit. */
function partsOf(variant: CatalogVariant, bySku: ReadonlyMap<string | null, string>) {
  const parts = (variant.inventory_items ?? []).flatMap((link) => {
    const variantId = link.inventory?.sku ? bySku.get(link.inventory.sku) : undefined;
    return variantId ? [{ variantId, quantity: link.required_quantity }] : [];
  });
  return parts.length > 0 ? parts : [{ variantId: variant.id, quantity: 1 }];
}

/** @param date A moment. @returns Its day, in UTC. */
function dayOf(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** @param day A day. @returns Its totals before anything is counted. */
function emptyDay(day: string): DayTotals {
  return { day, revenue: 0, orders: 0, cogs: 0, shipping: 0, refunds: 0, adSpend: {} };
}

/** @param totals The sums of a day. @returns The same sums, without floating-point noise. */
function rounded(totals: DayTotals): DayTotals {
  return {
    ...totals,
    revenue: cents(totals.revenue),
    cogs: cents(totals.cogs),
    shipping: cents(totals.shipping),
    refunds: cents(totals.refunds),
  };
}
