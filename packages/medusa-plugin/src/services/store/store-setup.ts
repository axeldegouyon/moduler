import {
  createApiKeysWorkflow,
  createRegionsWorkflow,
  createSalesChannelsWorkflow,
  createShippingOptionsWorkflow,
  createShippingProfilesWorkflow,
  createStockLocationsWorkflow,
  createTaxRegionsWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
  linkSalesChannelsToStockLocationWorkflow,
  updateRegionsWorkflow,
  updateStoresWorkflow,
} from "@medusajs/medusa/core-flows";
import type { MedusaContainer, SalesChannelDTO } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import { paymentProviderId, type StoreConfig } from "@modulerjs/config";
import { SUPPLY_MODULE } from "../../modules/supply";
import type SupplyModuleService from "../../modules/supply/service";

const FULFILLMENT_PROVIDER = "supplier_supplier";
const LOCATION_NAME = "Supplier";
/** Marks the sales channel of the storefront, which keeps it when the store is renamed. */
const CHANNEL_MARK = { moduler: "storefront" };

/**
 * Write the name of the store where Medusa's admin shows it.
 *
 * @param container Medusa's container.
 * @param name The name.
 */
export async function nameStore(container: MedusaContainer, name: string): Promise<void> {
  const [store] = await container.resolve(Modules.STORE).listStores();
  await updateStoresWorkflow(container).run({
    input: { selector: { id: store.id }, update: { name } },
  });
  const channels = container.resolve(Modules.SALES_CHANNEL);
  const [channel] = await channels.listSalesChannels({ metadata: CHANNEL_MARK } as never);
  if (channel) await channels.updateSalesChannels(channel.id, { name });
}

/** Creates in Medusa what the store config describes. Running it again changes nothing. */
export class StoreSetup {
  /**
   * @param container Medusa's container.
   * @param config The store config.
   * @param shipFromCountry Where the parcels of the active supplier leave from.
   */
  constructor(
    private readonly container: MedusaContainer,
    private readonly config: StoreConfig,
    private readonly shipFromCountry: string,
  ) {}

  /**
   * Create or update the sales channel, regions, taxes, location and shipping options. The
   * supplier's rates must be synced first.
   *
   * @returns The publishable key of the storefront.
   */
  async run(): Promise<{ publishableKey: string; salesChannelId: string; locationId: string }> {
    const salesChannelId = await this.ensureSalesChannel();
    await this.ensureRegions();
    await this.ensureTaxes();
    const locationId = await this.ensureLocation(salesChannelId);
    await this.ensureLocales();
    await this.updateStore(salesChannelId, locationId);
    await this.ensureShippingOptions(locationId);
    const publishableKey = await this.ensurePublishableKey(salesChannelId);
    return { publishableKey, salesChannelId, locationId };
  }

  /** @returns The id of the store's sales channel. */
  private async ensureSalesChannel(): Promise<string> {
    const name = this.config.identity.name;
    const service = this.container.resolve(Modules.SALES_CHANNEL);
    const [marked] = await service.listSalesChannels({ metadata: CHANNEL_MARK } as never);
    const existing = marked ?? (await service.listSalesChannels({ name }))[0];
    const channel = existing ?? (await this.createSalesChannel(name));
    await service.updateSalesChannels(channel.id, {
      name,
      metadata: { ...channel.metadata, ...CHANNEL_MARK },
    } as never);
    return channel.id;
  }

  /** @param name The name. @returns The new sales channel. */
  private async createSalesChannel(name: string): Promise<SalesChannelDTO> {
    const { result } = await createSalesChannelsWorkflow(this.container).run({
      input: { salesChannelsData: [{ name }] },
    });
    return result[0];
  }

  /** Create or update one region per region of the config. */
  private async ensureRegions(): Promise<void> {
    const existing = await this.container.resolve(Modules.REGION).listRegions({}, { take: 1000 });
    for (const region of this.config.regions) {
      const values = {
        name: region.name,
        currency_code: region.currency,
        countries: region.countries,
        payment_providers: region.paymentProviders.map(paymentProviderId),
        automatic_taxes: true,
        is_tax_inclusive: true,
        metadata: { moduler_id: region.id, default_locale: region.defaultLocale },
      };
      const known = existing.find((candidate) => candidate.metadata?.moduler_id === region.id);
      if (known) {
        await updateRegionsWorkflow(this.container).run({
          input: { selector: { id: known.id }, update: values },
        });
      } else {
        await createRegionsWorkflow(this.container).run({ input: { regions: [values] } });
      }
    }
  }

  /** Create the VAT of each country; a rate edited in the admin is kept. */
  private async ensureTaxes(): Promise<void> {
    const existing = await this.container.resolve(Modules.TAX).listTaxRegions({}, { take: 1000 });
    const known = new Set(existing.map((region) => region.country_code));
    const missing = this.config.regions
      .flatMap((region) =>
        region.countries.map((country) => ({ country, rate: region.vatRates[country] })),
      )
      .filter(({ country }) => !known.has(country));
    if (missing.length === 0) return;
    await createTaxRegionsWorkflow(this.container).run({
      input: missing.map(({ country, rate }) => ({
        country_code: country,
        provider_id: "tp_system",
        default_tax_rate: { name: "VAT", code: `vat-${country}`, rate },
      })),
    });
  }

  /**
   * Create the location stock is counted at.
   *
   * @param salesChannelId The store's sales channel.
   * @returns The location's id.
   */
  private async ensureLocation(salesChannelId: string): Promise<string> {
    const service = this.container.resolve(Modules.STOCK_LOCATION);
    const address = { address_1: "", country_code: this.shipFromCountry };
    const [existing] = await service.listStockLocations(
      { name: LOCATION_NAME },
      { relations: ["address"] },
    );
    if (existing) {
      if (existing.address?.country_code !== this.shipFromCountry) {
        await service.updateStockLocations(existing.id, { address });
      }
      return existing.id;
    }
    const { result } = await createStockLocationsWorkflow(this.container).run({
      input: {
        locations: [
          {
            name: LOCATION_NAME,
            address,
          },
        ],
      },
    });
    const [{ id }] = result;
    await this.container.resolve(ContainerRegistrationKeys.LINK).create({
      [Modules.STOCK_LOCATION]: { stock_location_id: id },
      [Modules.FULFILLMENT]: { fulfillment_provider_id: FULFILLMENT_PROVIDER },
    });
    await linkSalesChannelsToStockLocationWorkflow(this.container).run({
      input: { id, add: [salesChannelId] },
    });
    return id;
  }

  /** Declare the languages of the store, so that its products can be translated to them. */
  private async ensureLocales(): Promise<void> {
    const service = this.container.resolve(Modules.TRANSLATION);
    const { locales } = this.config;
    const known = new Set((await service.listLocales({ code: locales })).map(({ code }) => code));
    const names = new Intl.DisplayNames(["en"], { type: "language" });
    const missing = locales.filter((code) => !known.has(code));
    if (missing.length === 0) return;
    await service.createLocales(missing.map((code) => ({ code, name: names.of(code) ?? code })));
  }

  /**
   * Set the store's name, currencies, languages and defaults.
   *
   * @param salesChannelId The default sales channel.
   * @param locationId The default location.
   */
  private async updateStore(salesChannelId: string, locationId: string): Promise<void> {
    const [store] = await this.container.resolve(Modules.STORE).listStores();
    const { regions, defaultRegion, identity, locales } = this.config;
    const main = regions.find((region) => region.id === defaultRegion)!;
    const currencies = [...new Set(regions.map((region) => region.currency))];
    await updateStoresWorkflow(this.container).run({
      input: {
        selector: { id: store.id },
        update: {
          name: identity.name,
          default_sales_channel_id: salesChannelId,
          default_location_id: locationId,
          supported_currencies: currencies.map((currency_code) => ({
            currency_code,
            is_default: currency_code === main.currency,
            is_tax_inclusive: true,
          })),
          supported_locales: locales.map((locale_code) => ({ locale_code })),
        },
      },
    });
  }

  /**
   * Offer each supplier method in every country of the store. The provider hides the
   * methods that have no rate for a cart.
   *
   * @param locationId The location parcels leave from.
   */
  private async ensureShippingOptions(locationId: string): Promise<void> {
    const fulfillment = this.container.resolve(Modules.FULFILLMENT);
    const supply = this.container.resolve<SupplyModuleService>(SUPPLY_MODULE);
    const countries = this.config.regions.flatMap((region) => region.countries);
    const geoZones = countries.map((country_code) => ({ type: "country" as const, country_code }));

    let [set] = await fulfillment.listFulfillmentSets(
      { name: LOCATION_NAME },
      { relations: ["service_zones"] },
    );
    if (!set) {
      set = await fulfillment.createFulfillmentSets({
        name: LOCATION_NAME,
        type: "shipping",
        service_zones: [{ name: LOCATION_NAME, geo_zones: geoZones }],
      });
      await this.container.resolve(ContainerRegistrationKeys.LINK).create({
        [Modules.STOCK_LOCATION]: { stock_location_id: locationId },
        [Modules.FULFILLMENT]: { fulfillment_set_id: set.id },
      });
    } else {
      await fulfillment.updateServiceZones(set.service_zones[0].id, { geo_zones: geoZones });
    }
    const profileId = await this.ensureShippingProfile();
    const [methods, options] = await Promise.all([
      supply.listSupplierShippingMethods({
        is_active: true,
        supplier: { is_active: true },
      } as never),
      fulfillment.listShippingOptions({ provider_id: FULFILLMENT_PROVIDER } as never),
    ]);
    const offered = new Set(options.map((option) => option.data?.method_code));
    const missing = methods.filter((method) => !offered.has(method.supplier_code));
    if (missing.length === 0) return;
    await createShippingOptionsWorkflow(this.container).run({
      input: missing.map((method) => ({
        name: method.name,
        price_type: "calculated" as const,
        provider_id: FULFILLMENT_PROVIDER,
        service_zone_id: set.service_zones[0].id,
        shipping_profile_id: profileId,
        data: { id: method.supplier_code, method_code: method.supplier_code },
        type: {
          label: method.name,
          description: method.name,
          code: method.supplier_code.toLowerCase(),
        },
        rules: [
          { attribute: "enabled_in_store", operator: "eq" as const, value: "true" },
          { attribute: "is_return", operator: "eq" as const, value: "false" },
        ],
      })),
    });
  }

  /** @returns The id of the default shipping profile. */
  async ensureShippingProfile(): Promise<string> {
    const service = this.container.resolve(Modules.FULFILLMENT);
    const [existing] = await service.listShippingProfiles({ type: "default" });
    if (existing) return existing.id;
    const { result } = await createShippingProfilesWorkflow(this.container).run({
      input: { data: [{ name: "Default", type: "default" }] },
    });
    return result[0].id;
  }

  /**
   * Create the key that identifies the storefront; it is public by design.
   *
   * @param salesChannelId The sales channel it opens.
   * @returns The key.
   */
  private async ensurePublishableKey(salesChannelId: string): Promise<string> {
    const title = "Storefront";
    const service = this.container.resolve(Modules.API_KEY);
    const [existing] = await service.listApiKeys({ title, type: "publishable" });
    if (existing) return existing.token;
    const { result } = await createApiKeysWorkflow(this.container).run({
      input: { api_keys: [{ title, type: "publishable", created_by: "" }] },
    });
    await linkSalesChannelsToApiKeyWorkflow(this.container).run({
      input: { id: result[0].id, add: [salesChannelId] },
    });
    return result[0].token;
  }
}
