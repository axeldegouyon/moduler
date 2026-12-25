import type { StoreConfig } from "@modulerjs/config";
import { cents } from "../../../lib/money";

export interface ProductCosts {
  /** Average order value of the product, VAT excluded. */
  price: number;
  unitCost: number;
  shippingCost: number;
}

export interface ProductEconomics {
  price: number;
  cogs: number;
  paymentFees: number;
  returnAllowance: number;
  /** What is left to pay for advertising and profit. */
  contributionMargin: number;
  contributionMarginPercent: number;
  /** Null when the product loses money before any advertising. */
  breakEvenRoas: number | null;
  breakEvenCpa: number;
  targetRoas: number | null;
}

/**
 * Compute the contribution margin of a product and the ad performance it needs.
 *
 * @param costs The product's price and costs, VAT excluded.
 * @param settings The economics section of the store config.
 * @returns The figures, rounded to cents.
 */
export function productEconomics(
  costs: ProductCosts,
  settings: StoreConfig["economics"],
): ProductEconomics {
  const { price } = costs;
  const cogs = costs.unitCost + costs.shippingCost;
  const paymentFees = (price * settings.paymentFeePercent) / 100 + settings.paymentFeeFixed;
  const returnAllowance = (price * settings.returnAllowancePercent) / 100;
  const margin = price - cogs - paymentFees - returnAllowance;
  const roas = (left: number) => (left > 0 ? cents(price / left) : null);
  return {
    price: cents(price),
    cogs: cents(cogs),
    paymentFees: cents(paymentFees),
    returnAllowance: cents(returnAllowance),
    contributionMargin: cents(margin),
    contributionMarginPercent: price > 0 ? cents((margin / price) * 100) : 0,
    breakEvenRoas: roas(margin),
    breakEvenCpa: cents(Math.max(margin, 0)),
    targetRoas: roas(margin - settings.targetProfitPerOrder),
  };
}

export interface DayTotals {
  day: string;
  /** VAT excluded, shipping included. */
  revenue: number;
  orders: number;
  cogs: number;
  shipping: number;
  refunds: number;
  adSpend: Partial<Record<string, number>>;
}

export interface DailyPnl extends DayTotals {
  paymentFees: number;
  totalAdSpend: number;
  /** Revenue divided by total ad spend; null without ad spend. */
  mer: number | null;
  contributionProfit: number;
}

/**
 * Compute the P&L of one day.
 *
 * @param totals The day's totals.
 * @param settings The economics section of the store config.
 * @returns The day's result, rounded to cents.
 */
export function dailyPnl(totals: DayTotals, settings: StoreConfig["economics"]): DailyPnl {
  const paymentFees =
    (totals.revenue * settings.paymentFeePercent) / 100 + totals.orders * settings.paymentFeeFixed;
  const totalAdSpend = Object.values(totals.adSpend).reduce<number>(
    (sum, spend) => sum + (spend ?? 0),
    0,
  );
  return {
    ...totals,
    paymentFees: cents(paymentFees),
    totalAdSpend: cents(totalAdSpend),
    mer: totalAdSpend > 0 ? cents(totals.revenue / totalAdSpend) : null,
    contributionProfit: cents(
      totals.revenue - totals.cogs - totals.shipping - paymentFees - totals.refunds - totalAdSpend,
    ),
  };
}
