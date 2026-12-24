import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { IMAGE, product, reviews } from "../testing/fixtures.js";
import {
  AddToCart,
  DeliveryEstimate,
  ProductProvider,
  SelectedPrice,
  StickyBuyBar,
  SubscriptionOption,
  TrustBar,
  VariantPicker,
  VolumeTiers,
} from "./buy-area.js";
import { BeforeAfter, Benefits, ClosingCta, Faq, FaqItem, Guarantee, HowTo } from "./content.js";
import { BundleContent, BundleUpsell, Claims, Gallery, SafetyInfo } from "./product-details.js";
import { Breadcrumbs, Pagination, ProductGrid, RelatedProducts } from "./products.js";
import { PhotoStrip, RatingSummary, Reviews } from "./reviews.js";

export default { title: "Product" } satisfies Meta;
type Story = StoryObj;

const other = {
  ...product,
  id: "prod_2",
  handle: "bulb",
  title: "Warm bulb",
  rating: product.rating,
};
const bundle = {
  ...product,
  id: "prod_3",
  handle: "lamp-set",
  title: "Lamp and bulb",
  variants: [
    {
      ...product.variants[0]!,
      components: [
        { product_id: product.id, title: product.title, quantity: 1 },
        { product_id: other.id, title: other.title, quantity: 1 },
      ],
    },
  ],
};

export const BuyArea: Story = {
  render: () => (
    <ProductProvider product={product}>
      <h1>{product.title}</h1>
      <RatingSummary rating={product.rating} />
      <SelectedPrice />
      <VariantPicker />
      <VolumeTiers />
      <SubscriptionOption />
      <TrustBar paymentMethods={["Visa", "Mastercard", "PayPal"]} />
      <DeliveryEstimate />
      <StickyBuyBar>
        <AddToCart />
      </StickyBuyBar>
    </ProductProvider>
  ),
};

export const Pictures: Story = {
  render: () => <Gallery images={product.images} title={product.title} />,
};

export const Details: Story = {
  render: () => (
    <>
      <h1>{product.title}</h1>
      <Claims claims={product.claims} />
      <BundleContent bundle={bundle} products={[product, other]} />
      <BundleUpsell bundle={bundle} />
      <SafetyInfo safety={product.safety} />
    </>
  ),
};

export const CustomerReviews: Story = {
  render: () => (
    <>
      <h1>{product.title}</h1>
      <PhotoStrip reviews={reviews.reviews} />
      <Reviews productId={product.id} first={reviews} />
    </>
  ),
};

export const Lists: Story = {
  render: () => (
    <>
      <Breadcrumbs items={[{ name: "Lamps", path: "/categories/lamps" }]} />
      <h1>Lamps</h1>
      <ProductGrid products={[product, other]} headingLevel={2} />
      <Pagination path="/categories/lamps" page={2} pageCount={3} />
      <RelatedProducts products={[other]} />
    </>
  ),
};

export const PageContent: Story = {
  name: "Page content",
  render: () => (
    <>
      <h1>{product.title}</h1>
      <Benefits
        title="Why it helps"
        items={[{ title: "Soft light", text: "No glare at night." }]}
      />
      <HowTo
        title="How to use it"
        steps={[{ title: "Plug it in", text: "Any EU socket works." }]}
      />
      <BeforeAfter
        title="In a real room"
        before={{ src: IMAGE, alt: "A dark corner", label: "Before" }}
        after={{ src: IMAGE, alt: "The same corner, lit", label: "After" }}
      />
      <Faq title="Questions">
        <FaqItem question="Is the bulb included?">Yes, one warm bulb.</FaqItem>
      </Faq>
      <Guarantee title="Take your time">
        <p>Send it back within 14 days.</p>
      </Guarantee>
      <ClosingCta title="Ready for a softer evening?">
        <a href="#top">Back to the lamp</a>
      </ClosingCta>
    </>
  ),
};
