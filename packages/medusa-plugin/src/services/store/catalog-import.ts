import {
  batchInventoryItemLevelsWorkflow,
  createAndLinkProductOptionsToProductWorkflow,
  createProductCategoriesWorkflow,
  createProductsWorkflow,
  createProductVariantsWorkflow,
  updateProductCategoriesWorkflow,
  updateProductsWorkflow,
} from "@medusajs/medusa/core-flows";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
  ProductStatus,
} from "@medusajs/framework/utils";
import { type CatalogSeed, catalogSeedSchema, SUBSCRIPTION_INTERVALS_KEY } from "@modulerjs/config";
import type { CatalogPictures, UploadedPictures } from "./catalog-pictures";
import { CatalogTranslations } from "./catalog-translations";
import { PRODUCT_INFO_MODULE } from "../../modules/product-info";
import type ProductInfoModuleService from "../../modules/product-info/service";
import { assertLeavesNotice } from "../../modules/subscriptions/domain/intervals";
import { SUPPLY_MODULE } from "../../modules/supply";
import type SupplyModuleService from "../../modules/supply/service";

/** Stock given to a variant whose supplier reports none. */
export const UNLIMITED_STOCK = 1_000_000;

type SeedProduct = CatalogSeed["products"][number];
type SeedVariant = SeedProduct["variants"][number];

interface Targets {
  salesChannelId: string;
  locationId: string;
  shippingProfileId: string;
  supplierId: string;
  /** The languages of the store, and the one its catalog is written in. */
  locales: readonly string[];
  defaultLocale: string;
  /** How long before a charge a subscriber is told, in days. */
  noticeDays: number;
}

export interface ImportReport {
  created: number;
  updated: number;
}

export interface KnownProduct {
  id: string;
  handle: string;
  metadata: { catalog_pictures?: UploadedPictures } | null;
  options: { id: string; title: string; values: { id: string; value: string }[] }[];
  variants: {
    id: string;
    sku: string;
    title: string;
    inventory_items: { inventory_item_id: string; required_quantity: number }[];
  }[];
}

/** Loads a catalog from its file. Products are matched by handle, variants by SKU. */
export class CatalogImport {
  /**
   * @param container Medusa's container.
   * @param targets Where the catalog goes.
   * @param pictures Uploads the pictures.
   */
  constructor(
    private readonly container: MedusaContainer,
    private readonly targets: Targets,
    private readonly pictures: Pick<CatalogPictures, "publish">,
  ) {}

  /**
   * Import a catalog. Running it again with the same content changes nothing.
   *
   * @param input The seed.
   * @returns How many products were created and updated.
   * @throws {MedusaError} If the seed is invalid; the message lists each problem.
   */
  async run(input: unknown): Promise<ImportReport> {
    const parsed = catalogSeedSchema.safeParse(input);
    if (!parsed.success) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Invalid catalog seed:\n${parsed.error.issues
          .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
          .join("\n")}`,
      );
    }
    const seed = parsed.data;
    for (const { subscriptionIntervalsDays } of seed.products) {
      assertLeavesNotice(subscriptionIntervalsDays, this.targets.noticeDays);
    }
    const categories = await this.importCategories(seed.categories);
    const translations = new CatalogTranslations(this.container, this.targets, seed.words);
    await translations.saveCategories(seed.categories, categories);
    const weights = new Map(
      seed.products.flatMap((product) =>
        product.variants.map((variant) => [variant.sku, variant.weightG ?? 0] as const),
      ),
    );
    const report: ImportReport = { created: 0, updated: 0 };
    const isBundle = (product: SeedProduct) =>
      product.variants.some((variant) => variant.components.length > 0);
    // Bundles come last, because they reserve the stock of their components.
    for (const bundles of [false, true]) {
      for (const product of seed.products.filter((entry) => isBundle(entry) === bundles)) {
        report[await this.importProduct(product, categories, weights)] += 1;
        await translations.saveProduct(product, (await this.findProduct(product.handle))!);
      }
    }
    return report;
  }

  /**
   * Create or update the categories.
   *
   * @param categories The categories, in any order.
   * @returns The id of each category, by handle.
   */
  private async importCategories(categories: CatalogSeed["categories"]) {
    const { data } = await this.query().graph({
      entity: "product_category",
      fields: ["id", "handle"],
      filters: { handle: categories.map((category) => category.handle) },
    });
    const ids = new Map(data.map((category) => [category.handle, category.id]));
    const pending = [...categories];
    while (pending.length > 0) {
      const index = pending.findIndex(({ parent }) => !parent || ids.has(parent));
      if (index < 0) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Unknown parent of category ${pending[0].handle}`,
        );
      }
      const [{ handle, name, description, parent }] = pending.splice(index, 1);
      const values = {
        name,
        description,
        is_active: true,
        parent_category_id: parent ? ids.get(parent)! : null,
      };
      const known = ids.get(handle);
      if (known) {
        await updateProductCategoriesWorkflow(this.container).run({
          input: { selector: { id: known }, update: values },
        });
      } else {
        const { result } = await createProductCategoriesWorkflow(this.container).run({
          input: { product_categories: [{ handle, ...values }] },
        });
        ids.set(handle, result[0].id);
      }
    }
    return ids;
  }

  /**
   * Create or update one product, publishing it last so that every check applies.
   *
   * @param product The product.
   * @param categories The category ids.
   * @param weights The weight of each SKU.
   * @returns What was done.
   */
  private async importProduct(
    product: SeedProduct,
    categories: Map<string, string>,
    weights: Map<string, number>,
  ): Promise<keyof ImportReport> {
    const existing = await this.findProduct(product.handle);
    const skuToItem = await this.componentItems(product);
    const { urls, uploaded } = await this.pictures.publish(
      product.images,
      existing?.metadata?.catalog_pictures,
    );
    const values = {
      title: product.title,
      subtitle: product.subtitle ?? "",
      description: product.description,
      images: urls.map((url) => ({ url })),
      thumbnail: urls[0],
      category_ids: product.categories.map((handle) => categories.get(handle)!),
      sales_channels: [{ id: this.targets.salesChannelId }],
      shipping_profile_id: this.targets.shippingProfileId,
      metadata: {
        attributes: product.attributes,
        attribute_translations: Object.fromEntries(
          Object.entries(product.translations).map(([locale, texts]) => [locale, texts.attributes]),
        ),
        [SUBSCRIPTION_INTERVALS_KEY]: product.subscriptionIntervalsDays,
        catalog_pictures: uploaded,
      },
    };
    const variants = product.variants.map((variant) => {
      const known = existing?.variants.find((candidate) => candidate.sku === variant.sku);
      return {
        ...(known && { id: known.id }),
        sku: variant.sku,
        title: variant.title,
        manage_inventory: true,
        weight:
          variant.weightG ??
          variant.components.reduce(
            (sum, component) => sum + (weights.get(component.sku) ?? 0) * component.quantity,
            0,
          ),
        options: optionsOf(variant),
        prices: pricesOf(variant),
        ...(!known &&
          variant.components.length > 0 && {
            inventory_items: variant.components.map((component) => ({
              inventory_item_id: skuToItem.get(component.sku)!,
              required_quantity: component.quantity,
            })),
          }),
      };
    });

    if (existing) {
      const option_ids = await this.importOptions(product, existing);
      const kept = variants.filter((variant) => "id" in variant);
      await updateProductsWorkflow(this.container).run({
        input: { products: [{ id: existing.id, ...values, option_ids, variants: kept }] },
      });
      // Only the creation of a variant gives it an item to count in the stock.
      const product_variants = variants
        .filter((variant) => !("id" in variant))
        .map((variant) => ({ ...variant, product_id: existing.id }));
      if (product_variants.length > 0) {
        await createProductVariantsWorkflow(this.container).run({ input: { product_variants } });
      }
    } else {
      await createProductsWorkflow(this.container).run({
        input: {
          products: [
            {
              handle: product.handle,
              status: ProductStatus.DRAFT,
              ...values,
              options: optionsOfProduct(product),
              variants,
            },
          ],
        },
      });
    }
    const saved = (await this.findProduct(product.handle))!;
    await this.importStock(product, saved);
    await this.importSupplierProducts(product, saved);
    await this.importProductInfo(product, saved.id);
    await updateProductsWorkflow(this.container).run({
      input: {
        products: [
          {
            id: saved.id,
            status: product.published ? ProductStatus.PUBLISHED : ProductStatus.DRAFT,
          },
        ],
      },
    });
    return existing ? "updated" : "created";
  }

  /**
   * Give a product that exists already the options and values of its new variants. Medusa refuses
   * a variant whose values it does not know.
   *
   * @param product The seed product.
   * @param existing The product in Medusa.
   * @returns The options the product keeps.
   */
  private async importOptions(product: SeedProduct, existing: KnownProduct): Promise<string[]> {
    const wanted = optionsOfProduct(product);
    const known = new Map(existing.options.map((option) => [option.title, option]));
    const add = wanted
      .filter(({ title }) => !known.has(title))
      .map((option) => ({ ...option, is_exclusive: true }));
    const update = wanted.flatMap(({ title, values }) => {
      const option = known.get(title);
      const missing = values.filter((value) => !option?.values.some((one) => one.value === value));
      return option && missing.length > 0
        ? [{ product_option_id: option.id, add: missing.map((value) => ({ value })) }]
        : [];
    });
    if (add.length > 0 || update.length > 0) {
      await createAndLinkProductOptionsToProductWorkflow(this.container).run({
        input: { product_id: existing.id, add, update },
      });
    }
    const titles = new Set(wanted.map(({ title }) => title));
    const { options } = add.length > 0 ? (await this.findProduct(product.handle))! : existing;
    return options.filter(({ title }) => titles.has(title)).map(({ id }) => id);
  }

  /**
   * Set the first stock of new variants, also those added to a product that exists already. The
   * supplier sync owns it afterwards.
   *
   * @param product The seed product.
   * @param saved The product in Medusa.
   */
  private async importStock(product: SeedProduct, saved: KnownProduct) {
    const location_id = this.targets.locationId;
    const stock = new Map(
      product.variants
        .filter((variant) => variant.components.length === 0)
        .flatMap((variant) => {
          const item = saved.variants.find(({ sku }) => sku === variant.sku)?.inventory_items[0];
          return item ? [[item.inventory_item_id, variant.stock ?? UNLIMITED_STOCK] as const] : [];
        }),
    );
    if (stock.size === 0) return;
    const known = await this.container
      .resolve(Modules.INVENTORY)
      .listInventoryLevels({ inventory_item_id: [...stock.keys()], location_id });
    for (const { inventory_item_id } of known) stock.delete(inventory_item_id);
    const levels = [...stock].map(([inventory_item_id, stocked_quantity]) => ({
      inventory_item_id,
      location_id,
      stocked_quantity,
    }));
    if (levels.length === 0) return;
    await batchInventoryItemLevelsWorkflow(this.container).run({
      input: { create: levels, update: [], delete: [] },
    });
  }

  /**
   * Map the variants to the supplier's SKUs. A cost the supplier synced is kept.
   *
   * @param product The seed product.
   * @param saved The product in Medusa.
   */
  private async importSupplierProducts(product: SeedProduct, saved: KnownProduct) {
    const supply = this.container.resolve<SupplyModuleService>(SUPPLY_MODULE);
    const known = await supply.listSupplierProducts({
      supplier_id: this.targets.supplierId,
      variant_id: saved.variants.map((variant) => variant.id),
    });
    for (const { sku, supplier, stock } of product.variants) {
      if (!supplier) continue;
      const variantId = saved.variants.find((variant) => variant.sku === sku)!.id;
      const mapped = known.find((candidate) => candidate.variant_id === variantId);
      if (!mapped) {
        await supply.createSupplierProducts({
          supplier_id: this.targets.supplierId,
          variant_id: variantId,
          supplier_sku: supplier.sku,
          unit_cost: supplier.unitCost,
          currency_code: supplier.currency,
          stock_qty: stock ?? null,
        });
      } else if (mapped.supplier_sku !== supplier.sku) {
        await supply.updateSupplierProducts({ id: mapped.id, supplier_sku: supplier.sku });
      }
    }
  }

  /**
   * Save the safety information and the claims. Claims wait for an operator's approval.
   *
   * @param product The seed product.
   * @param productId The product in Medusa.
   */
  private async importProductInfo(product: SeedProduct, productId: string) {
    const info = this.container.resolve<ProductInfoModuleService>(PRODUCT_INFO_MODULE);
    const { safety } = product;
    if (safety) {
      await info.saveSafetyInfo(
        productId,
        {
          manufacturer_name: safety.manufacturerName,
          manufacturer_address: safety.manufacturerAddress,
          manufacturer_country: safety.manufacturerCountry,
          responsible_person_name: safety.responsiblePersonName ?? null,
          responsible_person_address: safety.responsiblePersonAddress ?? null,
          product_identifier: safety.identifier,
          warnings: safety.warnings,
        },
        "seed",
        this.targets.locales,
      );
    }
    const known = await info.listApprovedClaims({ product_id: productId });
    const missing = product.claims.filter(
      (claim) => !known.some((row) => row.locale === claim.locale && row.claim_text === claim.text),
    );
    if (missing.length > 0) {
      await info.createApprovedClaims(
        missing.map((claim) => ({
          product_id: productId,
          locale: claim.locale,
          claim_text: claim.text,
          evidence_ref: claim.evidence ?? null,
        })),
      );
    }
  }

  /**
   * Find the stock item of each component of a product.
   *
   * @param product The seed product.
   * @returns The inventory item ids, by SKU.
   */
  private async componentItems(product: SeedProduct): Promise<Map<string, string>> {
    const skus = product.variants.flatMap(({ components }) => components.map(({ sku }) => sku));
    if (skus.length === 0) return new Map();
    const { data } = await this.query().graph({
      entity: "variant",
      fields: ["sku", "inventory_items.inventory_item_id"],
      filters: { sku: skus },
    });
    return new Map(
      (data as unknown as KnownProduct["variants"]).map((variant) => [
        variant.sku,
        variant.inventory_items[0].inventory_item_id,
      ]),
    );
  }

  /**
   * Find a product.
   *
   * @param handle Its handle.
   * @returns The product, or undefined.
   */
  private async findProduct(handle: string): Promise<KnownProduct | undefined> {
    const { data } = await this.query().graph({
      entity: "product",
      fields: [
        "id",
        "handle",
        "metadata",
        "variants.id",
        "variants.sku",
        "variants.title",
        "options.id",
        "options.title",
        "options.values.id",
        "options.values.value",
        "variants.inventory_items.inventory_item_id",
        "variants.inventory_items.required_quantity",
      ],
      filters: { handle },
    });
    return (data as unknown as KnownProduct[])[0];
  }

  /** @returns Medusa's query engine. */
  private query() {
    return this.container.resolve(ContainerRegistrationKeys.QUERY);
  }
}

/** Option given to a product that has none, because Medusa requires one. */
const DEFAULT_OPTION = "Default";

/** @param variant A seed variant. @returns Its option values. */
function optionsOf(variant: SeedVariant): Record<string, string> {
  return Object.keys(variant.options).length > 0
    ? variant.options
    : { [DEFAULT_OPTION]: variant.title };
}

/** @param product A seed product. @returns Its options with every value used. */
function optionsOfProduct(product: SeedProduct): { title: string; values: string[] }[] {
  const values = new Map<string, Set<string>>();
  for (const variant of product.variants) {
    for (const [title, value] of Object.entries(optionsOf(variant))) {
      values.set(title, (values.get(title) ?? new Set()).add(value));
    }
  }
  return [...values].map(([title, set]) => ({ title, values: [...set] }));
}

/** @param variant A seed variant. @returns Its base prices and quantity tiers. */
function pricesOf(variant: SeedVariant) {
  const tiers = [...variant.tiers].sort((a, b) => a.from - b.from);
  return [
    ...Object.entries(variant.prices).map(([currency_code, amount]) => ({ currency_code, amount })),
    ...tiers.flatMap((tier, index) =>
      Object.entries(tier.prices).map(([currency_code, amount]) => ({
        currency_code,
        amount,
        min_quantity: tier.from,
        ...(tiers[index + 1] && { max_quantity: tiers[index + 1].from - 1 }),
      })),
    ),
  ];
}
