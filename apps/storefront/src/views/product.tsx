import {
  AddToCart,
  Benefits,
  ClosingCta,
  DeliveryEstimate,
  Faq,
  FaqItem,
  Guarantee,
  HowTo,
  SelectedPrice,
  StickyBuyBar,
  SubscriptionOption,
  TrustBar,
  VariantPicker,
  VolumeTiers,
} from "@modulerjs/storefront-kit";
import { paymentMethods } from "@/lib/pages";
import { store } from "@/lib/storefront";
import { textsOf } from "@/lib/texts";

/** Everything needed to buy, in the order that answers a shopper's questions. */
export function BuyArea() {
  return (
    <div className="buy-area">
      <SelectedPrice />
      <VariantPicker />
      <VolumeTiers />
      <SubscriptionOption />
      <TrustBar paymentMethods={paymentMethods()} />
      <DeliveryEstimate />
      <StickyBuyBar>
        <AddToCart />
      </StickyBuyBar>
    </div>
  );
}

/** What convinces below the buy area; each block can be removed or moved. */
export async function ProductStory({ locale }: { locale: string }) {
  const { t } = textsOf(locale);
  const { returns } = await store.readConfig();
  const days = returns.windowDays;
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
      <UsageSteps locale={locale} />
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
export function UsageSteps({ locale, title }: { locale: string; title?: string }) {
  const { t } = textsOf(locale);
  return (
    <HowTo
      title={title ?? t("product.howTitle")}
      steps={[
        { title: t("product.how1"), text: t("product.how1Text") },
        { title: t("product.how2"), text: t("product.how2Text") },
        { title: t("product.how3"), text: t("product.how3Text") },
      ]}
    />
  );
}
