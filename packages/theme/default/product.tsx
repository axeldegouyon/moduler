import {
  AddToCart,
  Benefits,
  Breadcrumbs,
  BundleContent,
  BundleUpsell,
  Claims,
  ClosingCta,
  DeliveryEstimate,
  Faq,
  FaqItem,
  Gallery,
  Guarantee,
  HowTo,
  PhotoStrip,
  ProductProvider,
  RatingSummary,
  RelatedProducts,
  Reviews,
  SafetyInfo,
  SelectedPrice,
  StickyBuyBar,
  SubscriptionOption,
  TrustBar,
  VariantPicker,
  VolumeTiers,
} from "@modulerjs/storefront-kit";
import type {
  AfterPurchaseProps,
  LandingProps,
  ProductProps,
  ThemeContext,
} from "@modulerjs/storefront-kit/theme";
import type { DefaultThemeText } from "./texts.js";

type Context = ThemeContext<DefaultThemeText>;

/** A product, from what it changes for the customer to the proof and the related products. */
export function ProductLayout(props: ProductProps<DefaultThemeText>) {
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

/** The landing page of a bundle, for emails and other warm traffic, with one thing to do. */
export function Landing(props: LandingProps<DefaultThemeText>) {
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

/** Says how to use the products, and suggests one that goes with them. */
export function AfterPurchase({ context, products }: AfterPurchaseProps<DefaultThemeText>) {
  const { t } = context;
  return (
    <>
      <UsageSteps context={context} title={t("confirmation.howTitle")} />
      <RelatedProducts products={products} title={t("confirmation.next")} />
    </>
  );
}

/** Everything needed to buy, in the order that answers a shopper's questions. */
function BuyArea({ context }: { context: Context }) {
  return (
    <div className="buy-area">
      <SelectedPrice />
      <VariantPicker />
      <VolumeTiers />
      <SubscriptionOption />
      <TrustBar paymentMethods={context.paymentMethods} />
      <DeliveryEstimate />
      <StickyBuyBar>
        <AddToCart />
      </StickyBuyBar>
    </div>
  );
}

/** What convinces below the buy area; each block can be removed or moved. */
function ProductStory({ context }: { context: Context }) {
  const { t, config } = context;
  const days = config.returns.windowDays;
  return (
    <>
      <Benefits
        title={t("product.benefitsTitle")}
        items={[
          { title: t("product.benefit1"), text: t("product.benefit1Text") },
          { title: t("product.benefit2"), text: t("product.benefit2Text") },
          { title: t("product.benefit3"), text: t("product.benefit3Text") },
        ]}
      />
      <UsageSteps context={context} title={t("product.howTitle")} />
      <Faq title={t("product.faqTitle")}>
        <FaqItem question={t("product.faq1")}>{t("product.faq1Text")}</FaqItem>
        <FaqItem question={t("product.faq2")}>{t("product.faq2Text", { days })}</FaqItem>
      </Faq>
      <Guarantee title={t("product.guarantee")}>
        <p>{t("product.guaranteeText", { days })}</p>
      </Guarantee>
      <ClosingCta title={t("product.closing")}>
        <a href="#buy" className="mk-button">
          {t("product.closingCta")}
        </a>
      </ClosingCta>
    </>
  );
}

/** How to use the products, before and after the purchase. */
function UsageSteps({ context, title }: { context: Context; title: string }) {
  const { t } = context;
  return (
    <HowTo
      title={title}
      steps={[
        { title: t("product.how1"), text: t("product.how1Text") },
        { title: t("product.how2"), text: t("product.how2Text") },
        { title: t("product.how3"), text: t("product.how3Text") },
      ]}
    />
  );
}
