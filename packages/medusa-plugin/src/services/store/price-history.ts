import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, QueryContext } from "@medusajs/framework/utils";
import type { StoreConfig } from "@modulerjs/config";
import type ProductInfoModuleService from "../../modules/product-info/service";
import { regionIds } from "./regions";

interface PricedVariant {
  id: string;
  calculated_price?: {
    calculated_amount: number | null;
    original_amount: number | null;
  } | null;
}

const PAGE = 200;

/** Records what each variant costs, day by day, as the Omnibus directive requires. */
export class PriceHistory {
  /** @param container Medusa's container. @param info Where prices are kept. @param config The regions. */
  constructor(
    private readonly container: MedusaContainer,
    private readonly info: Pick<ProductInfoModuleService, "recordPrices">,
    private readonly config: Pick<StoreConfig, "regions">,
  ) {}

  /**
   * Record the current price of every published variant, in every currency.
   *
   * @param now The current time.
   */
  async record(now: Date = new Date()): Promise<void> {
    const query = this.container.resolve(ContainerRegistrationKeys.QUERY);
    const regions = await regionIds(this.container);
    const day = now.toISOString().slice(0, 10);
    const currencies = new Map(this.config.regions.map((region) => [region.currency, region.id]));
    for (const [currencyCode, regionKey] of currencies) {
      for (let skip = 0; ; skip += PAGE) {
        const { data } = await query.graph({
          entity: "variant",
          fields: ["id", "calculated_price.*"],
          filters: { product: { status: "published" } } as never,
          pagination: { take: PAGE, skip, order: { id: "ASC" } },
          context: {
            calculated_price: QueryContext({
              currency_code: currencyCode,
              region_id: regions.get(regionKey),
            }),
          },
        });
        const variants = data as unknown as PricedVariant[];
        await this.info.recordPrices(
          day,
          variants.flatMap(({ id, calculated_price: price }) =>
            typeof price?.calculated_amount !== "number"
              ? []
              : [
                  {
                    variantId: id,
                    currencyCode,
                    amount: price.calculated_amount,
                    onSale: price.calculated_amount < (price.original_amount ?? 0),
                  },
                ],
          ),
        );
        if (variants.length < PAGE) break;
      }
    }
  }
}
