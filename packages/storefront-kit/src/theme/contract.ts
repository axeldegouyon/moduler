import type { StorefrontConfig } from "@modulerjs/config";
import type { MessageKey } from "@modulerjs/languages/interface";
import type { ComponentType, ReactNode } from "react";
import type {
  Category,
  CategoryDetails,
  Product,
  ProductSummary,
  ReviewPage,
} from "../data/types.js";
import type { Page, PageSummary } from "../pages/page-library.js";

/**
 * What a theme and the store agree on. A new version of Moduler can give a theme more, but it
 * never takes away or renames what is here without a new major version.
 */

/** Writes a text: one of the kit, or one that the theme asks the store for. */
export type ThemeTranslate<Key extends string = never> = (
  key: Key | MessageKey,
  values?: Record<string, string | number>,
) => string;

/** What every part of a theme receives. */
export interface ThemeContext<Key extends string = never> {
  /** The language of the page. */
  locale: string;
  t: ThemeTranslate<Key>;
  /** The store and its settings. It stays on the server: never give it to a client component. */
  config: StorefrontConfig;
  /** Every category, with its parent. */
  categories: Category[];
  /** Every page of this language, without its content: legal pages, articles and the others. */
  pages: PageSummary[];
  /** The names of the payment methods, for the buy area. */
  paymentMethods: string[];
  /** Build the address of a page in the language of the visitor. */
  href: (path: string) => string;
}

interface WithContext<Key extends string> {
  context: ThemeContext<Key>;
}

/** The shared header, navigation and footer around a page. */
export interface LayoutProps<Key extends string = never> extends WithContext<Key> {
  children: ReactNode;
}
export type LogoProps<Key extends string = never> = WithContext<Key>;

export interface HomeProps<Key extends string = never> extends WithContext<Key> {
  /** The most recent products. */
  products: ProductSummary[];
  /** The articles and guides, the most recent first. */
  articles: PageSummary[];
}

export interface ProductProps<Key extends string = never> extends WithContext<Key> {
  product: Product;
  /** Null when the store has no reviews. */
  reviews: ReviewPage | null;
  /** Products of the same category. */
  related: ProductSummary[];
  /** A bundle that holds this product, when there is one. */
  bundle: Product | null;
  /** What the product is made of, when it is a bundle. */
  parts: ProductSummary[];
}

/** The page of a bundle for warm traffic, inside the layout of the checkout. */
export interface LandingProps<Key extends string = never> extends WithContext<Key> {
  bundle: Product;
  parts: ProductSummary[];
  reviews: ReviewPage | null;
}

export interface CategoryProps<Key extends string = never> extends WithContext<Key> {
  category: CategoryDetails;
  products: ProductSummary[];
  page: number;
  pageCount: number;
}

/** The list of the articles. */
export interface BlogProps<Key extends string = never> extends WithContext<Key> {
  /** The articles and guides, the most recent first. */
  articles: PageSummary[];
}

/** A legal page, an article or any other page. */
export interface ContentProps<Key extends string = never> extends WithContext<Key> {
  page: Page;
  /** The category the page belongs to. */
  category: Category | null;
  /** The products it recommends. */
  products: ProductSummary[];
  /** Other articles to read, those with the same tags first; empty on a page that is not one. */
  suggestions: PageSummary[];
  /** The content of the page. */
  children: ReactNode;
}

/** What follows the thanks after an order. */
export interface AfterPurchaseProps<Key extends string = never> extends WithContext<Key> {
  products: ProductSummary[];
}

/** The design of a store. */
export interface Theme<Key extends string = never> {
  /** The colour of the browser around the pages, on phones. */
  color: string;
  /** Also shown above the checkout, whose layout is the kit's. */
  Logo: ComponentType<LogoProps<Key>>;
  Layout: ComponentType<LayoutProps<Key>>;
  Home: ComponentType<HomeProps<Key>>;
  Blog: ComponentType<BlogProps<Key>>;
  Content: ComponentType<ContentProps<Key>>;
  Landing: ComponentType<LandingProps<Key>>;
  AfterPurchase: ComponentType<AfterPurchaseProps<Key>>;
  /** Choose the layout of a product, for example from its category or one of its attributes. */
  productLayout: (product: Product) => ComponentType<ProductProps<Key>>;
  /** Choose the layout of a category. */
  categoryLayout: (category: CategoryDetails) => ComponentType<CategoryProps<Key>>;
}

/**
 * Declare a theme. The compiler names what is missing.
 *
 * @param theme The parts of the theme.
 * @returns The theme.
 */
export function defineTheme<Key extends string = never>(theme: Theme<Key>): Theme<Key> {
  return theme;
}

/**
 * The CSS variables that the stylesheet of a theme must give a value to, on `:root`. The kit draws
 * its components and the checkout with them.
 */
export const THEME_TOKENS = [
  "--color-background",
  "--color-surface",
  "--color-text",
  "--color-muted",
  "--color-line",
  "--color-control",
  "--color-accent",
  "--color-accent-strong",
  "--color-on-accent",
  "--color-saving",
  "--color-error",
  "--color-focus",
  "--font-body",
  "--font-heading",
  "--text-small",
  "--text-body",
  "--text-large",
  "--text-h3",
  "--text-h2",
  "--text-h1",
  "--weight-heading",
  "--leading",
  "--space-1",
  "--space-2",
  "--space-3",
  "--space-4",
  "--space-5",
  "--space-6",
  "--space-7",
  "--radius-small",
  "--radius",
  "--width-page",
  "--width-text",
] as const;
