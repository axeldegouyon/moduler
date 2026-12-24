import type { StoreConfig } from "@moduler/config";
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

/** Prices shipping from the local copy of the supplier's rates, never from its API. */
export class ShippingQuoteService {
  readonly #policy: ShippingPricePolicy;

  /** @param supply The local rates. @param shipping The store's shipping settings. */
  constructor(
    private readonly supply: Pick<SupplyModuleService, "listSupplierShippingMethods">,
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
    const methods = await this.supply.listSupplierShippingMethods(
      { is_active: true, supplier: { is_active: true } } as never,
      { relations: ["rates"] },
    );
    return methods
      .flatMap((method) => {
        const rate = method.rates.find(
          (candidate) =>
            candidate.country_code === parcel.countryCode &&
            candidate.currency_code === parcel.currencyCode &&
            candidate.weight_from_g <= weight &&
            weight < candidate.weight_to_g,
        );
        if (!rate) return [];
        const cost = Number(rate.cost_amount);
        const price = this.#policy.price(
          { amount: cost, currencyCode: rate.currency_code },
          parcel.total,
        );
        return {
          methodId: method.id,
          methodCode: method.supplier_code,
          name: method.name,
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
}
