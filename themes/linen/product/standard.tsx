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
import type { ProductProps } from "@modulerjs/storefront-kit/theme";
import { BuyArea } from "../parts/buy-area.tsx";
import { ProductStory } from "../parts/product-story.tsx";
import type { LinenText } from "../texts.ts";

/** A product, from what it changes for the customer to the proof and the related products. */
export function StandardProduct(props: ProductProps<LinenText>) {
  const { context, product, reviews, related, bundle, parts } = props;
  const [category] = product.categories;
  return (
    <>
      <Breadcrumbs
        items={[
          ...(category ? [{ name: category.name, path: `/categories/${category.handle}` }] : []),
          { name: product.title, path: `/products/${product.handle}` },
        ]}
      />
      <ProductProvider product={product}>
        <div className="product" id="buy">
          <Gallery images={product.images} title={product.title} />
          <div>
            <h1>{product.title}</h1>
            {product.subtitle && <p className="lead">{product.subtitle}</p>}
            <RatingSummary rating={product.rating} />
            <BuyArea context={context} />
            {bundle && <BundleUpsell bundle={bundle} />}
          </div>
        </div>
        {reviews && <PhotoStrip reviews={reviews.reviews} />}
        <section className="product-text">
          <p>{product.description}</p>
          <Claims claims={product.claims} />
          <BundleContent bundle={product} products={parts} />
          <SafetyInfo safety={product.safety} />
        </section>
        <ProductStory context={context} />
      </ProductProvider>
      {reviews && <Reviews productId={product.id} first={reviews} />}
      <RelatedProducts products={related} />
    </>
  );
}
