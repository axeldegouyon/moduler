import type { StorefrontConfig } from "@modulerjs/config";
import Link from "next/link";
import { MDXRemote } from "next-mdx-remote/rsc";
import type { ComponentProps, ComponentType } from "react";
import remarkGfm from "remark-gfm";
import { BundleUpsell } from "../components/product-details.js";
import { Faq, FaqItem } from "../components/content.js";
import { ContactForm, EmailCapture } from "../components/forms.js";
import { ProductCard, ProductGrid } from "../components/products.js";
import type { Catalog } from "../data/catalog.js";
import { APPROVED_COMPONENTS, onlyApprovedComponents } from "./approved-components.js";
import type { Page } from "./page-list.js";
import { settingText } from "./setting-text.js";

/**
 * Renders a page of the store's content.
 *
 * @param props The page, the catalog its products come from, and the config its settings come from.
 */
export function PageContent(props: { page: Page; catalog: Catalog; config: StorefrontConfig }) {
  const { page, catalog, config } = props;
  return (
    <MDXRemote
      source={page.source}
      components={componentsOf(catalog, config, page.locale)}
      options={{ mdxOptions: { remarkPlugins: [remarkGfm, onlyApprovedComponents] } }}
    />
  );
}

/** @param catalog The catalog. @param config The store config. @param locale The page's locale. @returns What a page may use. */
function componentsOf(catalog: Catalog, config: StorefrontConfig, locale: string) {
  const components = {
    ProductGrid: async (props: { products?: string; category?: string; limit?: string }) => {
      const limit = Math.min(Number(props.limit) || 12, 48);
      if (props.products) {
        return <ProductGrid products={await readProducts(catalog, props.products, locale)} />;
      }
      const category = props.category ? await catalog.getCategory(props.category, locale) : null;
      const { products } = await catalog.listProducts(locale, {
        ...(category && { categoryId: category.id }),
        limit,
      });
      return <ProductGrid products={products} />;
    },
    ProductCard: async ({ product }: { product: string }) => {
      const [found] = await readProducts(catalog, product, locale);
      return found ? <ProductCard product={found} /> : null;
    },
    BundleOffer: async ({ product }: { product: string }) => {
      const bundle = await catalog.getProduct(product, locale);
      return bundle && <BundleUpsell bundle={bundle} />;
    },
    Faq,
    FaqItem,
    EmailCapture,
    ContactForm,
    Setting: ({ name }: { name: string }) => settingText(config, name, locale),
  } satisfies Record<keyof typeof APPROVED_COMPONENTS, unknown>;
  return {
    ...(components as unknown as Record<string, ComponentType>),
    a: ({ href = "", ...props }: ComponentProps<"a">) =>
      href.startsWith("/") ? (
        <Link href={`/${locale}${href}`} {...props} />
      ) : (
        <a href={href} {...props} />
      ),
  };
}

/** @param handles Handles, separated by commas. @returns The products that exist, in this order. */
async function readProducts(catalog: Catalog, handles: string, locale: string) {
  const products = await Promise.all(
    handles.split(",").map((handle) => catalog.getProduct(handle.trim(), locale)),
  );
  return products.filter((product) => product !== null);
}
