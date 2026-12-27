import { Benefits, ClosingCta, Faq, FaqItem, Guarantee } from "@modulerjs/storefront";
import type { ThemeContext } from "@modulerjs/storefront/theme";
import type { LinenText } from "../content/index.ts";
import { UsageSteps } from "./usage-steps.tsx";

/** What convinces below the buy area; each block can be removed or moved. */
export function ProductStory({ context }: { context: ThemeContext<LinenText> }) {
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
