import type {
  CalculatedShippingOptionPrice,
  CartPropsForFulfillment,
  CreateFulfillmentResult,
  FulfillmentOption,
} from "@medusajs/framework/types";
import { AbstractFulfillmentProviderService, MedusaError } from "@medusajs/framework/utils";
import type { StoreConfig } from "@modulerjs/config";
import { SUPPLY_MODULE } from "../../modules/supply";
import type SupplyModuleService from "../../modules/supply/service";
import { type Parcel, ShippingQuoteService } from "../../services/supply/shipping-quotes";

type PriceContext = CartPropsForFulfillment;

/** Offers the supplier's methods as Medusa shipping options, priced from local rates. */
export default class SupplierFulfillmentProvider extends AbstractFulfillmentProviderService {
  static override identifier = "supplier";
  readonly #supply: SupplyModuleService;
  readonly #quotes: ShippingQuoteService;

  /**
   * @param cradle The fulfillment module's container, with access to the supply module.
   * @param options The store config.
   */
  constructor(cradle: { [SUPPLY_MODULE]: SupplyModuleService }, options: { config: StoreConfig }) {
    super();
    this.#supply = cradle[SUPPLY_MODULE];
    this.#quotes = new ShippingQuoteService(this.#supply, options.config.shipping);
  }

  /** @inheritdoc */
  override async getFulfillmentOptions(): Promise<FulfillmentOption[]> {
    const methods = await this.#supply.listSupplierShippingMethods({ is_active: true });
    return methods.map((method) => ({
      id: method.supplier_code,
      name: method.name,
      method_code: method.supplier_code,
    }));
  }

  /** @inheritdoc */
  override async validateOption(data: Record<string, unknown>): Promise<boolean> {
    return typeof data.method_code === "string";
  }

  /** @inheritdoc */
  override async validateFulfillmentData(
    optionData: Record<string, unknown>,
    _data: Record<string, unknown>,
    context: PriceContext,
  ): Promise<Record<string, unknown>> {
    // The method travels with the order; nothing sent by the browser is kept.
    const quote = await this.#quote(optionData, context);
    return { method_code: quote.methodCode, estimate: quote.estimate };
  }

  /** @inheritdoc */
  override async canCalculate(): Promise<boolean> {
    return true;
  }

  /** @inheritdoc */
  override async calculatePrice(
    optionData: Record<string, unknown>,
    _data: Record<string, unknown>,
    context: PriceContext,
  ): Promise<CalculatedShippingOptionPrice> {
    const quote = await this.#quote(optionData, context);
    return { calculated_amount: quote.price, is_calculated_price_tax_inclusive: true };
  }

  /** @inheritdoc */
  override async createFulfillment(): Promise<CreateFulfillmentResult> {
    // The routing service hands the order to the supplier once the payment is captured.
    return { data: {}, labels: [] };
  }

  /** @inheritdoc */
  override async cancelFulfillment(): Promise<Record<string, unknown>> {
    return {};
  }

  /** @inheritdoc */
  override async createReturnFulfillment(): Promise<CreateFulfillmentResult> {
    return { data: {}, labels: [] };
  }

  /**
   * Quote the method of a shipping option for a cart.
   *
   * @param optionData The data of the shipping option.
   * @param context The cart.
   * @returns The quote.
   * @throws {MedusaError} If the method does not deliver this cart.
   */
  async #quote(optionData: Record<string, unknown>, context: PriceContext) {
    const parcel = parcelOf(context);
    const quote = parcel && (await this.#quotes.quote(parcel, String(optionData.method_code)));
    if (!quote) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "This shipping method does not deliver this cart",
      );
    }
    return quote;
  }
}

/**
 * Describe a cart as a parcel.
 *
 * @param context The cart Medusa gives to its fulfillment providers.
 * @returns The parcel, or null without a destination.
 */
function parcelOf(context: PriceContext): Parcel | null {
  const cart = context as PriceContext & { currency_code?: string };
  const countryCode = cart.shipping_address?.country_code?.toLowerCase();
  if (!countryCode || !cart.currency_code) return null;
  return {
    countryCode,
    currencyCode: cart.currency_code,
    weightG: cart.items.reduce(
      (sum, item) => sum + (item.variant?.weight ?? 0) * Number(item.quantity),
      0,
    ),
    total: cart.items.reduce(
      (sum, item) => sum + Number(item.unit_price) * Number(item.quantity),
      0,
    ),
  };
}
