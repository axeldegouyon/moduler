import {
  BundleContent,
  Gallery,
  ProductProvider,
  RatingSummary,
  Reviews,
  SafetyInfo,
} from "@modulerjs/storefront-kit";
import { pageMetadata } from "@modulerjs/storefront-kit/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadPage } from "@/lib/pages";
import { store } from "@/lib/storefront";
import { BuyArea, ProductStory } from "@/views/product";

type Props = PageProps<"/[locale]/bundles/[handle]">;

/** Built at the first visit, then kept and refreshed. */
export const generateStaticParams = () => [];

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { locale } = await loadPage(props);
  const bundle = await store.catalog.getProduct((await props.params).handle, locale);
  if (!bundle) return {};
  // The product page is the one search engines list; this one is for people who know us.
  return pageMetadata(await store.readConfig(), {
    locale,
    path: `/bundles/${bundle.handle}`,
    title: bundle.title,
    description: bundle.subtitle,
    isPrivate: true,
  });
}

/** The landing page of a bundle, for emails and other warm traffic, with one thing to do. */
export default async function BundlePage(props: Props) {
  const { locale } = await loadPage(props);
  const { catalog } = store;
  const config = await store.readConfig();
  const bundle = await catalog.getProduct((await props.params).handle, locale);
  const components = bundle?.variants[0]?.components ?? [];
  if (!bundle || components.length === 0) notFound();
  const [{ products }, reviews] = await Promise.all([
    catalog.listProducts(locale, { ids: components.map((part) => part.product_id) }),
    config.flags.reviews ? catalog.listReviews(components[0]!.product_id) : null,
  ]);
  return (
    <ProductProvider product={bundle}>
      <div className="product" id="buy">
        <Gallery images={bundle.images} title={bundle.title} />
        <div>
          <h1>{bundle.title}</h1>
          {bundle.subtitle && <p className="lead">{bundle.subtitle}</p>}
          <RatingSummary rating={bundle.rating} />
          <BuyArea />
        </div>
      </div>
      <BundleContent bundle={bundle} products={products} />
      <ProductStory locale={locale} />
      {reviews && <Reviews productId={components[0]!.product_id} first={reviews} />}
      <SafetyInfo safety={bundle.safety} />
    </ProductProvider>
  );
}
