import type { Money, StoreConfig } from "@modulerjs/config";
import { cents } from "../../../lib/money";

/** Prices a shipping method for the customer from what it costs at the supplier. */
export interface ShippingPricePolicy {
  /**
   * @param cost The supplier's cost.
   * @param cartTotal The value of the cart's items, in the same currency.
   * @returns The price before VAT rules are applied by Medusa.
   */
  price(cost: Money, cartTotal: number): Money;
}

/** Charges the supplier's cost. */
export class PassThroughPolicy implements ShippingPricePolicy {
  /** @inheritdoc */
  price(cost: Money): Money {
    return cost;
  }
}

/** Adds a percentage and a fixed amount to the supplier's cost. */
export class MarkupPolicy implements ShippingPricePolicy {
  /**
   * @param percent The percentage added to the cost.
   * @param fixed The amount added after the percentage.
   */
  constructor(
    private readonly percent: number,
    private readonly fixed: number,
  ) {}

  /** @inheritdoc */
  price(cost: Money): Money {
    return { ...cost, amount: cents(cost.amount * (1 + this.percent / 100) + this.fixed) };
  }
}

/** Charges the same amount whatever the cost. */
export class FlatPolicy implements ShippingPricePolicy {
  /** @param amount The amount charged. */
  constructor(private readonly amount: number) {}

  /** @inheritdoc */
  price(cost: Money): Money {
    return { ...cost, amount: this.amount };
  }
}

/** Makes shipping free from a cart total, and defers to another policy below it. */
export class FreeOverThresholdPolicy implements ShippingPricePolicy {
  /**
   * @param inner The policy that applies below the threshold.
   * @param thresholds The threshold of each currency.
   */
  constructor(
    private readonly inner: ShippingPricePolicy,
    private readonly thresholds: Readonly<Record<string, number>>,
  ) {}

  /** @inheritdoc */
  price(cost: Money, cartTotal: number): Money {
    const threshold = this.thresholds[cost.currencyCode];
    if (threshold !== undefined && cartTotal >= threshold) return { ...cost, amount: 0 };
    return this.inner.price(cost, cartTotal);
  }
}

/**
 * Build the policy a store configured.
 *
 * @param shipping The shipping section of the store config.
 * @returns The policy, with the free-shipping threshold applied on top.
 */
export function createShippingPricePolicy(shipping: StoreConfig["shipping"]): ShippingPricePolicy {
  const { price, freeOver } = shipping;
  const base =
    price.type === "flat"
      ? new FlatPolicy(price.amount)
      : price.type === "markup"
        ? new MarkupPolicy(price.percent, price.fixed)
        : new PassThroughPolicy();
  return new FreeOverThresholdPolicy(base, freeOver);
}
