import {
  BundleContent,
  Gallery,
  ProductProvider,
  RatingSummary,
  Reviews,
  SafetyInfo,
} from "@modulerjs/storefront";
import type { LandingProps } from "@modulerjs/storefront/theme";
import { BuyArea } from "../parts/buy-area.tsx";
import { ProductStory } from "../parts/product-story.tsx";
import type { LinenText } from "../content/index.ts";

/** The landing page of a bundle, for emails and other warm traffic, with one thing to do. */
export function Landing(props: LandingProps<LinenText>) {
  const { context, bundle, parts, reviews } = props;
  const [first] = bundle.variants[0]?.components ?? [];
  return (
    <ProductProvider product={bundle}>
      <div className="product" id="buy">
        <Gallery images={bundle.images} title={bundle.title} />
        <div>
          <h1>{bundle.title}</h1>
          {bundle.subtitle && <p className="lead">{bundle.subtitle}</p>}
          <RatingSummary rating={bundle.rating} />
          <BuyArea context={context} />
        </div>
      </div>
      <BundleContent bundle={bundle} products={parts} />
      <ProductStory context={context} />
      {reviews && first && <Reviews productId={first.product_id} first={reviews} />}
      <SafetyInfo safety={bundle.safety} />
    </ProductProvider>
  );
}
