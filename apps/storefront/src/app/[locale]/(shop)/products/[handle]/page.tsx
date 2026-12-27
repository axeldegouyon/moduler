import {
  Breadcrumbs,
  BundleContent,
  BundleUpsell,
  Claims,
  Gallery,
  PhotoStrip,
  ProductProvider,
  RatingSummary,
  RelatedProducts,
  Reviews,
  SafetyInfo,
} from "@modulerjs/storefront-kit";
import {
  breadcrumbsData,
  JsonLd,
  pageMetadata,
  productData,
} from "@modulerjs/storefront-kit/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadPage } from "@/lib/pages";
import { store } from "@/lib/storefront";
import { BuyArea, ProductStory } from "@/views/product";

type Props = PageProps<"/[locale]/products/[handle]">;

/** Built at the first visit, then kept and refreshed. */
export const generateStaticParams = () => [];

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { locale } = await loadPage(props);
  const product = await store.catalog.getProduct((await props.params).handle, locale);
  if (!product) return {};
  return pageMetadata(await store.readConfig(), {
    locale,
    path: `/products/${product.handle}`,
    title: product.title,
    description: product.subtitle || product.description,
    image: product.image,
  });
}

/** A product, from what it changes for the customer to the proof and the related products. */
export default async function ProductPage(props: Props) {
  const { locale, t } = await loadPage(props);
  const { catalog } = store;
  const config = await store.readConfig();
  const product = await catalog.getProduct((await props.params).handle, locale);
  if (!product) notFound();
  const components = product.variants[0]?.components ?? [];
  const bundleHandle = product.attributes.bundle;
  const [reviews, related, bundle, parts] = await Promise.all([
    config.flags.reviews ? catalog.listReviews(product.id) : null,
    catalog.listRelated(product, locale),
    typeof bundleHandle === "string" ? catalog.getProduct(bundleHandle, locale) : null,
    catalog.listProducts(locale, { ids: components.map((part) => part.product_id) }),
  ]);
  const [category] = product.categories;
  const trail = [
    ...(category ? [{ name: category.name, path: `/categories/${category.handle}` }] : []),
    { name: product.title, path: `/products/${product.handle}` },
  ];
  return (
    <>
      <JsonLd data={productData(config, product, locale)} />
      <JsonLd
        data={breadcrumbsData(config, locale, [{ name: t("common.home"), path: "/" }, ...trail])}
      />
      <Breadcrumbs items={trail} />
      <ProductProvider product={product}>
        <div className="product" id="buy">
          <Gallery images={product.images} title={product.title} />
          <div>
            <h1>{product.title}</h1>
            {product.subtitle && <p className="lead">{product.subtitle}</p>}
            <RatingSummary rating={product.rating} />
            <BuyArea />
            {bundle && <BundleUpsell bundle={bundle} />}
          </div>
        </div>
        {reviews && <PhotoStrip reviews={reviews.reviews} />}
        <section className="product-text">
          <p>{product.description}</p>
          <Claims claims={product.claims} />
          <BundleContent bundle={product} products={parts.products} />
          <SafetyInfo safety={product.safety} />
        </section>
        <ProductStory locale={locale} />
      </ProductProvider>
      {reviews && <Reviews productId={product.id} first={reviews} />}
      <RelatedProducts products={related} />
    </>
  );
}
