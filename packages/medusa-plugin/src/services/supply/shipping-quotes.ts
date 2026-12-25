import type { StoreConfig } from "@modulerjs/config";
import type SupplyModuleService from "../../modules/supply/service";
import { type DateRange, estimateDelivery } from "../../modules/supply/domain/delivery-estimator";
import {
  createShippingPricePolicy,
  type ShippingPricePolicy,
} from "../../modules/supply/domain/shipping-price-policy";

export interface Parcel {
  countryCode: string;
  currencyCode: string;
  /** Weight of the items in grams, without packaging. */
  weightG: number;
  /** Value of the items. */
  total: number;
}

export interface ShippingQuote {
  methodId: string;
  methodCode: string;
  name: string;
  /** What the customer pays, VAT included. */
  price: number;
  currencyCode: string;
  /** What the supplier charges; for operators only. */
  cost: number;
  estimate: DateRange;
}

/** The rates of the methods a store offers. */
const OFFERED = { shipping_method: { is_active: true, supplier: { is_active: true } } };

/** Prices shipping from the local copy of the supplier's rates, never from its API. */
export class ShippingQuoteService {
  readonly #policy: ShippingPricePolicy;

  /** @param supply The local rates. @param shipping The store's shipping settings. */
  constructor(
    private readonly supply: Pick<SupplyModuleService, "listShippingRates">,
    private readonly shipping: StoreConfig["shipping"],
  ) {
    this.#policy = createShippingPricePolicy(shipping);
  }

  /**
   * List the methods that can deliver a parcel.
   *
   * @param parcel The destination, weight and value.
   * @param now The day of the order.
   * @returns One quote per method, cheapest first; empty when none delivers there.
   */
  async availableMethods(parcel: Parcel, now: Date = new Date()): Promise<ShippingQuote[]> {
    const weight = parcel.weightG + this.shipping.packagingAllowanceG;
    const rates = await this.supply.listShippingRates(
      {
        ...OFFERED,
        country_code: parcel.countryCode,
        currency_code: parcel.currencyCode,
        weight_from_g: { $lte: weight },
        weight_to_g: { $gt: weight },
      } as never,
      { relations: ["shipping_method"] },
    );
    return rates
      .map((rate) => {
        const cost = Number(rate.cost_amount);
        const price = this.#policy.price(
          { amount: cost, currencyCode: rate.currency_code },
          parcel.total,
        );
        return {
          methodId: rate.shipping_method.id,
          methodCode: rate.shipping_method.supplier_code,
          name: rate.shipping_method.name,
          price: price.amount,
          currencyCode: rate.currency_code,
          cost,
          estimate: estimateDelivery(now, {
            handlingDays: { min: rate.handling_days_min, max: rate.handling_days_max },
            transitDays: { min: rate.transit_days_min, max: rate.transit_days_max },
          }),
        };
      })
      .sort((a, b) => a.price - b.price);
  }

  /**
   * Quote one method.
   *
   * @param parcel The destination, weight and value.
   * @param methodCode The supplier's code of the method.
   * @param now The day of the order.
   * @returns The quote, or null when the method cannot deliver the parcel.
   */
  async quote(
    parcel: Parcel,
    methodCode: string,
    now: Date = new Date(),
  ): Promise<ShippingQuote | null> {
    const quotes = await this.availableMethods(parcel, now);
    return quotes.find((quote) => quote.methodCode === methodCode) ?? null;
  }

  /**
   * Read what shipping costs, for many parcels at once.
   *
   * @param countryCodes The destinations.
   * @param currencyCode The currency of the rates.
   * @returns A function that gives, for the weight of the items, the average over the
   *   destinations of the cheapest method; zero when no method delivers it.
   */
  async averageCosts(
    countryCodes: string[],
    currencyCode: string,
  ): Promise<(weightG: number) => number> {
    const rates = await this.supply.listShippingRates({
      ...OFFERED,
      country_code: countryCodes,
      currency_code: currencyCode,
    } as never);
    return (weightG) => {
      const weight = weightG + this.shipping.packagingAllowanceG;
      const cheapest = new Map<string, number>();
      for (const rate of rates) {
        if (weight < rate.weight_from_g || weight >= rate.weight_to_g) continue;
        const known = cheapest.get(rate.country_code) ?? Infinity;
        cheapest.set(rate.country_code, Math.min(known, Number(rate.cost_amount)));
      }
      const costs = [...cheapest.values()];
      return costs.length > 0 ? costs.reduce((sum, cost) => sum + cost, 0) / costs.length : 0;
    };
  }
}
