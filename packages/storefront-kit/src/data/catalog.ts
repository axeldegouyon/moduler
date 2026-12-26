import { subscriptionIntervalsOf, translationFor } from "@modulerjs/config";
import { type Backend, CATALOG_TAG } from "./backend.js";
import type { LiveConfig } from "./live-config.js";
import { regionOf } from "./public-config.js";
import type {
  Category,
  CategoryDetails,
  CategoryLink,
  ProductPrice,
  Product,
  ProductSummary,
  ReviewPage,
  ProductSafety,
  Seo,
  Variant,
} from "./types.js";

const LIST_FIELDS =
  "id,handle,title,subtitle,description,thumbnail,metadata,created_at,*images,*categories,*options,*options.values,*variants,*variants.options,*variants.options.option,*variants.calculated_price,+variants.inventory_quantity";
const CATEGORY_FIELDS =
  "id,handle,name,description,rank,parent_category.id,parent_category.handle,parent_category.name,category_children.id,category_children.handle,category_children.name";
const PAGE = 100;

interface RawVariant {
  id: string;
  sku: string | null;
  title: string;
  manage_inventory: boolean;
  allow_backorder: boolean;
  inventory_quantity?: number;
  options: { value: string; option: { title: string } | null }[] | null;
  calculated_price?: {
    calculated_amount: number;
    original_amount: number;
    currency_code: string;
  } | null;
}

interface RawProduct {
  id: string;
  handle: string;
  title: string;
  subtitle: string | null;
  description: string | null;
  thumbnail: string | null;
  metadata:
    | (Record<string, unknown> & {
        attributes?: Record<string, unknown>;
        attribute_translations?: Record<string, Record<string, unknown>>;
      })
    | null;
  images: { url: string }[] | null;
  categories: CategoryLink[] | null;
  options: { title: string }[] | null;
  variants: RawVariant[] | null;
}

interface RawCategory extends CategoryLink {
  description: string | null;
  parent_category: CategoryLink | null;
  category_children: CategoryLink[] | null;
}

interface ProductExtras {
  safety: ProductSafety | null;
  claims: string[];
  lowest_prior_prices: Record<string, number>;
  offers: Record<string, Pick<Variant, "tiers" | "components">>;
  rating: { count: number; average: number | null };
  seo: Seo | null;
}

export interface ProductQuery {
  /** Only the products of a category. */
  categoryId?: string;
  /** Only these products. */
  ids?: string[];
  limit?: number;
  offset?: number;
}

/** Reads the catalog for the pages of a store; answers are cached until the catalog changes. */
export class Catalog {
  /** @param backend The backend. @param config The store config, with its live settings. */
  constructor(
    private readonly backend: Backend,
    private readonly config: Pick<LiveConfig, "base" | "read">,
  ) {}

  /**
   * Find Medusa's region of a locale.
   *
   * @param locale The locale of the page.
   * @returns The region's id.
   * @throws {Error} If the store was not seeded with its config.
   */
  async regionId(locale: string): Promise<string> {
    const [country] = regionOf(this.config.base, locale).countries;
    const { regions } = await this.backend.call<{
      regions: { id: string; countries: { iso_2: string }[] }[];
    }>("/store/regions", { query: { limit: PAGE }, cacheTag: CATALOG_TAG });
    const region = regions.find(({ countries }) =>
      countries.some(({ iso_2 }) => iso_2 === country),
    );
    if (!region) throw new Error(`No region delivers to ${country}: seed the store first`);
    return region.id;
  }

  /**
   * List products.
   *
   * @param locale The locale of the page.
   * @param query Which ones; the most recent first.
   * @returns A page of products and how many there are.
   */
  async listProducts(
    locale: string,
    query: ProductQuery = {},
  ): Promise<{ products: ProductSummary[]; count: number }> {
    if (query.ids?.length === 0) return { products: [], count: 0 };
    const { products, count } = await this.read(locale, {
      limit: query.limit ?? 24,
      offset: query.offset ?? 0,
      order: "-created_at",
      ...(query.categoryId && { category_id: [query.categoryId] }),
      ...(query.ids && { id: query.ids }),
    });
    return { products: products.map((product) => summarize(product)), count };
  }

  /**
   * Read one product with everything its page shows.
   *
   * @param handle The product's handle.
   * @param locale The locale of the page.
   * @returns The product, or null when it does not exist.
   */
  async getProduct(handle: string, locale: string): Promise<Product | null> {
    const { products } = await this.read(locale, { handle, limit: 1 });
    const [raw] = products;
    if (!raw) return null;
    const extras = await this.backend.call<ProductExtras>(`/store/moduler/products/${raw.id}`, {
      query: { locale, currency: regionOf(this.config.base, locale).currency },
      cacheTag: CATALOG_TAG,
    });
    const { flags } = await this.config.read();
    const variants = (raw.variants ?? []).map((variant): Variant => {
      const price = priceOf(variant);
      return {
        id: variant.id,
        sku: variant.sku,
        title: variant.title,
        options: Object.fromEntries(
          (variant.options ?? []).flatMap(({ option, value }) =>
            option ? [[option.title, value]] : [],
          ),
        ),
        price: price && {
          ...price,
          lowestPrior: price.compareAt ? (extras.lowest_prior_prices[variant.id] ?? null) : null,
        },
        inStock: isInStock(variant),
        tiers: extras.offers[variant.id]?.tiers ?? [],
        components: extras.offers[variant.id]?.components ?? [],
      };
    });
    return {
      ...summarize(raw),
      description: raw.description ?? "",
      images: (raw.images ?? []).map((image) => image.url),
      categories: (raw.categories ?? []).map(({ id, handle: slug, name }) => ({
        id,
        handle: slug,
        name,
      })),
      options: (raw.options ?? []).map(({ title }) => ({
        title,
        values: [...new Set(variants.flatMap((variant) => variant.options[title] ?? []))],
      })),
      variants,
      attributes: {
        ...raw.metadata?.attributes,
        ...translationFor(raw.metadata?.attribute_translations ?? {}, locale),
      },
      subscriptionIntervals: flags.subscriptions ? subscriptionIntervalsOf(raw.metadata) : [],
      safety: extras.safety,
      claims: extras.claims,
      rating: extras.rating,
      seo: extras.seo,
    };
  }

  /**
   * List the handles of every product, for the sitemap and static pages.
   *
   * @returns The handles, with the date of their last change.
   */
  async listHandles(): Promise<{ handle: string; updatedAt: string }[]> {
    const handles: { handle: string; updatedAt: string }[] = [];
    for (let offset = 0; ; offset += PAGE) {
      const { products, count } = await this.backend.call<{
        products: { handle: string; updated_at: string }[];
        count: number;
      }>("/store/products", {
        query: { fields: "handle,updated_at", limit: PAGE, offset },
        cacheTag: CATALOG_TAG,
      });
      handles.push(
        ...products.map((product) => ({ handle: product.handle, updatedAt: product.updated_at })),
      );
      if (offset + PAGE >= count) return handles;
    }
  }

  /**
   * List the categories.
   *
   * @param locale The locale of the page.
   * @returns Every category with its parent and children.
   */
  async listCategories(locale: string): Promise<Category[]> {
    const categories: Category[] = [];
    for (let offset = 0; ; offset += PAGE) {
      const { product_categories, count } = await this.backend.call<{
        product_categories: RawCategory[];
        count: number;
      }>("/store/product-categories", {
        query: { limit: PAGE, offset, locale, fields: CATEGORY_FIELDS },
        cacheTag: CATALOG_TAG,
      });
      categories.push(
        ...product_categories.map((category) => ({
          id: category.id,
          handle: category.handle,
          name: category.name,
          description: category.description ?? "",
          parent: category.parent_category,
          children: category.category_children ?? [],
        })),
      );
      if (offset + PAGE >= count) return categories;
    }
  }

  /**
   * Find a category.
   *
   * @param handle Its handle.
   * @param locale The locale of the page.
   * @returns The category with its texts for search engines, or null.
   */
  async getCategory(handle: string, locale: string): Promise<CategoryDetails | null> {
    const [categories, { seo }] = await Promise.all([
      this.listCategories(locale),
      this.backend.call<{ seo: Record<string, Seo> }>("/store/moduler/seo/categories", {
        query: { locale },
        cacheTag: CATALOG_TAG,
      }),
    ]);
    const category = categories.find((candidate) => candidate.handle === handle);
    return category ? { ...category, seo: seo[category.id] ?? null } : null;
  }

  /**
   * Read the first reviews of a product.
   *
   * @param productId The product.
   * @param limit How many.
   * @returns The reviews, those with photos first.
   */
  listReviews(productId: string, limit = 10): Promise<ReviewPage> {
    return this.backend.call(`/store/moduler/products/${productId}/reviews`, {
      query: { limit },
      cacheTag: CATALOG_TAG,
    });
  }

  /**
   * Suggest products from the same categories.
   *
   * @param product The product being read.
   * @param locale The locale of the page.
   * @param limit How many.
   * @returns Other products.
   */
  async listRelated(product: Product, locale: string, limit = 4): Promise<ProductSummary[]> {
    const [category] = product.categories;
    const { products } = await this.listProducts(locale, {
      ...(category && { categoryId: category.id }),
      limit: limit + 1,
    });
    return products.filter(({ id }) => id !== product.id).slice(0, limit);
  }

  /** @param locale The locale. @param query Medusa's filters. @returns The raw products. */
  private async read(locale: string, query: Record<string, unknown>) {
    const [country_code] = regionOf(this.config.base, locale).countries;
    return this.backend.call<{ products: RawProduct[]; count: number }>("/store/products", {
      query: {
        ...query,
        locale,
        fields: LIST_FIELDS,
        region_id: await this.regionId(locale),
        country_code,
      },
      cacheTag: CATALOG_TAG,
    });
  }
}

/** @param variant A variant. @returns Whether it can be bought now. */
function isInStock(variant: RawVariant): boolean {
  return (
    !variant.manage_inventory || variant.allow_backorder || (variant.inventory_quantity ?? 0) > 0
  );
}

/** @param variant A variant. @returns Its price, or null when it has none here. */
function priceOf(variant: RawVariant): ProductPrice | null {
  const price = variant.calculated_price;
  if (!price) return null;
  const { calculated_amount: amount, original_amount: original } = price;
  return {
    amount,
    currency: price.currency_code,
    compareAt: original > amount ? original : null,
    lowestPrior: null,
  };
}

/** @param product A raw product. @returns What a list shows of it. */
function summarize(product: RawProduct): ProductSummary {
  const variants = product.variants ?? [];
  const prices = variants.flatMap((variant) => priceOf(variant) ?? []);
  const amounts = new Set(prices.map((price) => price.amount));
  return {
    id: product.id,
    handle: product.handle,
    title: product.title,
    subtitle: product.subtitle ?? "",
    image: product.thumbnail ?? product.images?.[0]?.url ?? null,
    price: prices.sort((a, b) => a.amount - b.amount)[0] ?? null,
    hasSeveralPrices: amounts.size > 1,
    inStock: variants.some(isInStock),
  };
}
