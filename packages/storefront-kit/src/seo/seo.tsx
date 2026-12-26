import { type BaseConfig, type StorefrontConfig, storeUrl } from "@modulerjs/config";
import type { Metadata, MetadataRoute } from "next";
import type { Catalog } from "../data/catalog.js";
import type { Product } from "../data/types.js";
import type { PageList } from "../pages/page-list.js";

/** Pages about one visitor, which search engines must not list. */
const PRIVATE_PATHS = [
  "account",
  "affiliates",
  "a",
  "cart",
  "checkout",
  "order-confirmed",
  "order-status",
  "privacy-request",
  "review",
  "subscription",
  "withdrawal",
];

/**
 * Describe a page for search engines, with its versions in the other languages.
 *
 * @param config The store config.
 * @param page Its locale, its path without the locale, and what it is about.
 * @returns Next's metadata.
 */
export function pageMetadata(
  config: StorefrontConfig,
  page: {
    locale: string;
    path: string;
    title: string;
    description?: string;
    image?: string | null;
    /** The locales that have this page; all of them by default. */
    locales?: readonly string[];
    isPrivate?: boolean;
  },
): Metadata {
  const { locale, title, description, image, isPrivate, locales = config.locales } = page;
  const path = page.path === "/" ? "" : page.path;
  const url = `/${locale}${path}`;
  return {
    metadataBase: new URL(storeUrl(config)),
    title,
    ...(description && { description }),
    ...(isPrivate
      ? { robots: { index: false, follow: false } }
      : {
          alternates: {
            canonical: url,
            languages: Object.fromEntries([
              ...locales.map((other) => [other, `/${other}${path}`]),
              ...(locales.includes(config.defaultLocale)
                ? [["x-default", `/${config.defaultLocale}${path}`]]
                : []),
            ]),
          },
          openGraph: {
            title,
            description,
            url,
            siteName: config.identity.name,
            locale: locale.replace("-", "_"),
            type: "website" as const,
            ...(image && { images: [image] }),
          },
        }),
  };
}

interface SitemapEntry {
  /** The path without the locale. */
  path: string;
  updatedAt?: string;
  /** The locales that have the page. */
  locales: readonly string[];
}

/**
 * List every public page: home, categories, products and content.
 *
 * @param options The store config, the catalog and the content.
 * @returns The sitemap, with the language versions of each page.
 */
export async function buildSitemap(options: {
  config: BaseConfig;
  catalog: Pick<Catalog, "listCategories" | "listHandles">;
  pages: Pick<PageList, "list">;
}): Promise<MetadataRoute.Sitemap> {
  const { config, catalog, pages } = options;
  const base = storeUrl(config);
  const [categories, products] = await Promise.all([
    catalog.listCategories(config.defaultLocale),
    catalog.listHandles(),
  ]);
  const { locales } = config;
  const everywhere: SitemapEntry[] = [
    { path: "", locales },
    ...categories.map(({ handle }) => ({ path: `/categories/${handle}`, locales })),
    ...products.map(({ handle, updatedAt }) => ({
      path: `/products/${handle}`,
      updatedAt,
      locales,
    })),
  ];
  const content = new Map<string, SitemapEntry>();
  for (const locale of locales) {
    for (const page of pages.list(locale)) {
      const path = `/${page.slug}`;
      const entry = content.get(path) ?? { path, updatedAt: page.updated, locales: [] };
      content.set(path, { ...entry, locales: [...entry.locales, locale] });
    }
  }
  return [...everywhere, ...content.values()].flatMap((entry) => {
    const languages = Object.fromEntries(
      entry.locales.map((locale) => [locale, `${base}/${locale}${entry.path}`]),
    );
    return Object.values(languages).map((url) => ({
      url,
      ...(entry.updatedAt && { lastModified: entry.updatedAt }),
      alternates: { languages },
    }));
  });
}

/** @param config The store config. @returns What search engines may read. */
export function buildRobots(config: BaseConfig): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", ...PRIVATE_PATHS.map((path) => `/*/${path}$`)],
    },
    sitemap: `${storeUrl(config)}/sitemap.xml`,
  };
}

/**
 * Describe a product with schema.org.
 *
 * @param config The store config.
 * @param product The product.
 * @param locale The page's locale.
 * @returns The data of a `JsonLd`.
 */
export function productData(config: StorefrontConfig, product: Product, locale: string): object {
  const url = `${storeUrl(config)}/${locale}/products/${product.handle}`;
  const { count, average } = product.rating;
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.title,
    ...(product.description && { description: product.description }),
    ...(product.images.length > 0 && { image: product.images }),
    url,
    brand: { "@type": "Brand", name: config.identity.name },
    ...(average && {
      aggregateRating: { "@type": "AggregateRating", ratingValue: average, reviewCount: count },
    }),
    offers: product.variants.flatMap((variant) =>
      variant.price
        ? [
            {
              "@type": "Offer",
              ...(variant.sku && { sku: variant.sku }),
              name: variant.title,
              url,
              price: variant.price.amount.toFixed(2),
              priceCurrency: variant.price.currency.toUpperCase(),
              availability: `https://schema.org/${variant.inStock ? "InStock" : "OutOfStock"}`,
            },
          ]
        : [],
    ),
  };
}

/**
 * Describe where a page is with schema.org.
 *
 * @param config The store config.
 * @param locale The page's locale.
 * @param items From the home page to the page itself.
 * @returns The data of a `JsonLd`.
 */
export function breadcrumbsData(
  config: BaseConfig,
  locale: string,
  items: readonly { name: string; path: string }[],
): object {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map(({ name, path }, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name,
      item: `${storeUrl(config)}/${locale}${path === "/" ? "" : path}`,
    })),
  };
}

/** Structured data for search engines. */
export function JsonLd({ data }: { data: object }) {
  return (
    <script
      type="application/ld+json"
      // Escaped, so that no text of the catalog can close the element.
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  );
}
