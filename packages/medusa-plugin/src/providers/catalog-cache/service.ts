/**
 * What the cache may hold: products with their displayed prices, categories and regions. Anything
 * new in Medusa stays out until it is listed here.
 */
const CATALOG = new Set([
  "Product",
  "ProductCategory",
  "ProductCollection",
  "ProductImage",
  "ProductOption",
  "ProductOptionValue",
  "ProductTag",
  "ProductType",
  "ProductVariant",
  "Price",
  "PriceSet",
  "Region",
  "Country",
  "Translation",
]);

/** An entry Medusa wants to keep. Its tags name every record found in it: `Product:prod_1`. */
export interface CacheEntry {
  key: string;
  data: object;
  tags?: string[];
}

/** The part of Medusa's cache provider that changes here. */
export type CacheProvider = new (
  // TypeScript only lets a class extend a parameter whose constructor takes any arguments.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ...args: any[]
) => { set(entry: CacheEntry): Promise<void> };

/**
 * Tell whether an entry holds nothing but products, categories and regions.
 *
 * @param tags The tags of the entry.
 * @returns False as soon as one tag is about something else, or when there is none.
 */
export function isCatalog(tags: readonly string[] = []): boolean {
  return tags.length > 0 && tags.every((tag) => CATALOG.has(tag.split(":", 1)[0]!));
}

/**
 * Tell whether an entry is a list without any result. Its tags cannot name what is missing, so
 * nothing would remove it once a product exists.
 *
 * @param data The entry's content.
 * @returns True for an empty answer.
 */
function isEmpty(data: object): boolean {
  const rows = "data" in data ? data.data : data;
  return Array.isArray(rows) && rows.length === 0;
}

/**
 * Restrict a cache provider to the catalog. Medusa has one switch for all its queries, and some
 * of them read customers, promotions, stock locations or the rights of operators.
 *
 * @param Provider Medusa's provider.
 * @returns The same provider, which forgets every other entry.
 */
export function catalogOnly(Provider: CacheProvider): CacheProvider {
  return class CatalogCacheProvider extends Provider {
    static identifier = "catalog-cache";

    /** @param entry The entry to keep, if it only holds the catalog. */
    override async set(entry: CacheEntry): Promise<void> {
      if (isCatalog(entry.tags) && !isEmpty(entry.data)) await super.set(entry);
    }
  };
}
