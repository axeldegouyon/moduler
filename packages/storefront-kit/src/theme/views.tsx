import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import type { Storefront } from "../server.js";
import { BLOG, isArticle, type PageSummary } from "../pages/page-library.js";
import { PageContent } from "../pages/page-content.js";
import { articleData, breadcrumbsData, pageMetadata, productData } from "../seo/seo.js";
import type {
  BlogProps,
  CategoryProps,
  ContentProps,
  HomeProps,
  LandingProps,
  ProductProps,
  ThemeContext,
  ThemeTranslate,
} from "./contract.js";

const HOME_PRODUCTS = 8;
const CATEGORY_PRODUCTS = 24;
const SUGGESTIONS = 3;

type Store = Pick<Storefront, "base" | "catalog" | "pages" | "readConfig">;

/** What a page of the app needs: what to give to the theme, and what to give to search engines. */
export interface View<Props> {
  /** The props of the theme's component. */
  props: Props;
  /** The answer of Next's `generateMetadata`. */
  metadata: Metadata;
  /** What the page is about, with schema.org. Show each one with `JsonLd`. */
  data: object[];
}

/**
 * Read what every part of a theme receives.
 *
 * @param store The storefront.
 * @param page The language of the page, what writes its texts, and the payment methods.
 * @returns The context.
 */
export async function readContext<Key extends string>(
  store: Store,
  page: { locale: string; t: ThemeTranslate<Key>; paymentMethods: string[] },
): Promise<ThemeContext<Key>> {
  const { locale } = page;
  const [config, categories, pages] = await Promise.all([
    store.readConfig(),
    store.catalog.listCategories(locale),
    store.pages.list(locale),
  ]);
  const href = (path: string) => `/${locale}${path === "/" ? "" : path}`;
  return { ...page, config, categories, pages, href };
}

/**
 * Prepare the home page.
 *
 * @param store The storefront.
 * @param context What the theme receives.
 * @param texts Its title and its description for search engines.
 * @returns The page.
 */
export async function homeView<Key extends string>(
  store: Store,
  context: ThemeContext<Key>,
  texts: { title: string; description: string },
): Promise<View<HomeProps<Key>>> {
  const { locale, config, pages } = context;
  const { products } = await store.catalog.listProducts(locale, { limit: HOME_PRODUCTS });
  return {
    props: { context, products, articles: pages.filter(isArticle) },
    metadata: pageMetadata(config, { locale, path: "/", ...texts }),
    data: [],
  };
}

/**
 * Prepare the page of a product.
 *
 * @param store The storefront.
 * @param context What the theme receives.
 * @param handle The product.
 * @returns The page, or null when there is no such product.
 */
export async function productView<Key extends string>(
  store: Store,
  context: ThemeContext<Key>,
  handle: string,
): Promise<View<ProductProps<Key>> | null> {
  const { locale, config } = context;
  const { catalog } = store;
  const product = await catalog.getProduct(handle, locale);
  if (!product) return null;
  const components = product.variants[0]?.components ?? [];
  const bundleHandle = product.attributes.bundle;
  const [reviews, related, bundle, parts] = await Promise.all([
    config.flags.reviews ? catalog.listReviews(product.id) : null,
    catalog.listRelated(product, locale),
    typeof bundleHandle === "string" ? catalog.getProduct(bundleHandle, locale) : null,
    catalog.listProducts(locale, { ids: components.map((part) => part.product_id) }),
  ]);
  const path = `/products/${product.handle}`;
  return {
    props: { context, product, reviews, related, bundle, parts: parts.products },
    metadata: pageMetadata(config, {
      locale,
      path,
      title: product.title,
      description: product.subtitle || product.description,
      seo: product.seo,
      image: product.image,
    }),
    data: [
      productData(config, product, locale),
      breadcrumbs(context, [...trailOf(product.categories[0]), { name: product.title, path }]),
    ],
  };
}

/**
 * Prepare the landing page of a bundle.
 *
 * @param store The storefront.
 * @param context What the theme receives.
 * @param handle The bundle.
 * @returns The page, or null when there is no such bundle.
 */
export async function landingView<Key extends string>(
  store: Store,
  context: ThemeContext<Key>,
  handle: string,
): Promise<View<LandingProps<Key>> | null> {
  const { locale, config } = context;
  const { catalog } = store;
  const bundle = await catalog.getProduct(handle, locale);
  const [first, ...others] = bundle?.variants[0]?.components ?? [];
  if (!bundle || !first) return null;
  const [{ products }, reviews] = await Promise.all([
    catalog.listProducts(locale, { ids: [first, ...others].map((part) => part.product_id) }),
    config.flags.reviews ? catalog.listReviews(first.product_id) : null,
  ]);
  return {
    props: { context, bundle, parts: products, reviews },
    // The product page is the one search engines list; this one is for people who know the store.
    metadata: pageMetadata(config, {
      locale,
      path: `/bundles/${bundle.handle}`,
      title: bundle.title,
      description: bundle.subtitle,
      isPrivate: true,
    }),
    data: [],
  };
}

/**
 * Prepare a page of the products of a category.
 *
 * @param store The storefront.
 * @param context What the theme receives.
 * @param handle The category.
 * @param page Which page of its products; the first one by default.
 * @returns The page, or null when there is no such category or page.
 */
export async function categoryView<Key extends string>(
  store: Store,
  context: ThemeContext<Key>,
  handle: string,
  page = 1,
): Promise<View<CategoryProps<Key>> | null> {
  const { locale, config } = context;
  const category = await store.catalog.getCategory(handle, locale);
  if (!category || !Number.isInteger(page) || page < 1) return null;
  const { products, count } = await store.catalog.listProducts(locale, {
    categoryId: category.id,
    limit: CATEGORY_PRODUCTS,
    offset: (page - 1) * CATEGORY_PRODUCTS,
  });
  const pageCount = Math.max(1, Math.ceil(count / CATEGORY_PRODUCTS));
  if (page > pageCount) return null;
  const path = `/categories/${category.handle}`;
  return {
    props: { context, category, products, page, pageCount },
    metadata: pageMetadata(config, {
      locale,
      path: page === 1 ? path : `${path}/page/${page}`,
      title: page === 1 ? category.name : `${category.name} (${page})`,
      description: category.description,
      // The next pages would all have the same title.
      seo: page === 1 ? category.seo : null,
    }),
    data: [breadcrumbs(context, [...trailOf(category.parent), { name: category.name, path }])],
  };
}

/**
 * Prepare the list of the articles.
 *
 * @param store The storefront.
 * @param context What the theme receives.
 * @param texts Its title and its description.
 * @returns The page, or null when there is no article in this language.
 */
export async function blogView<Key extends string>(
  store: Store,
  context: ThemeContext<Key>,
  texts: { title: string; description?: string },
): Promise<View<BlogProps<Key>> | null> {
  const { locale, config, pages } = context;
  const articles = pages.filter(isArticle);
  if (articles.length === 0) return null;
  const lists = await Promise.all(
    config.locales.map(async (other) => [other, await store.pages.list(other)] as const),
  );
  const paths = Object.fromEntries(
    lists.flatMap(([other, list]) => (list.some(isArticle) ? [[other, BLOG]] : [])),
  );
  return {
    props: { context, articles },
    metadata: pageMetadata(config, { locale, path: BLOG, paths, ...texts }),
    data: [breadcrumbs(context, [{ name: texts.title, path: BLOG }])],
  };
}

/**
 * Prepare a legal page, an article or any other page. A visitor who comes from another language,
 * or from the address of a file that a page of the admin replaces, is sent to the right address.
 *
 * @param store The storefront.
 * @param context What the theme receives.
 * @param slug Its address, without the language.
 * @returns The page, or null when there is none.
 */
export async function contentView<Key extends string>(
  store: Store,
  context: ThemeContext<Key>,
  slug: string,
): Promise<View<ContentProps<Key>> | null> {
  const { locale, config, pages, href } = context;
  const { catalog } = store;
  const page = await store.pages.find(locale, slug);
  if (!page) {
    const moved = await store.pages.moved(locale, slug);
    if (moved && moved !== slug) redirect(href(`/${moved}`));
    return null;
  }
  const [category, products] = await Promise.all([
    page.category ? catalog.getCategory(page.category, locale) : null,
    Promise.all(page.products.map((handle) => catalog.getProduct(handle, locale))),
  ]);
  const children: ReactNode = <PageContent page={page} catalog={catalog} config={config} />;
  const path = `/${page.slug}`;
  return {
    props: {
      context,
      page,
      category,
      products: products.filter((product) => product !== null),
      suggestions: isArticle(page) ? suggest(page, pages) : [],
      children,
    },
    metadata: pageMetadata(config, {
      locale,
      path,
      paths: Object.fromEntries(
        Object.entries(page.paths).map(([other, own]) => [other, `/${own}`]),
      ),
      title: page.title,
      description: page.description,
      seo: page.seo,
      image: page.hero?.url,
    }),
    data: [
      ...(page.kind === "blog" ? [articleData(config, page)] : []),
      breadcrumbs(context, [...trailOf(category), { name: page.title, path }]),
    ],
  };
}

/** @param page An article. @param pages All pages. @returns Those that share its tags, then others. */
function suggest(page: PageSummary, pages: readonly PageSummary[]): PageSummary[] {
  const shared = ({ tags }: PageSummary) => tags.filter((tag) => page.tags.includes(tag)).length;
  return pages
    .filter((other) => isArticle(other) && other.slug !== page.slug)
    .sort((a, b) => shared(b) - shared(a))
    .slice(0, SUGGESTIONS);
}

/** @param category A category, if any. @returns Its step in the breadcrumbs. */
function trailOf(category: { name: string; handle: string } | null | undefined) {
  return category ? [{ name: category.name, path: `/categories/${category.handle}` }] : [];
}

/** @param context What the theme receives. @param trail The steps after the home page. */
function breadcrumbs(context: ThemeContext, trail: { name: string; path: string }[]): object {
  const { config, locale, t } = context;
  return breadcrumbsData(config, locale, [{ name: t("common.home"), path: "/" }, ...trail]);
}
