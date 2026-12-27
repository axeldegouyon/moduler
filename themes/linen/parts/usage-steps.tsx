import { HowTo } from "@modulerjs/storefront-kit";
import type { ThemeContext } from "@modulerjs/storefront-kit/theme";
import type { LinenText } from "../texts.ts";

/** How to use the products, before and after the purchase. */
export function UsageSteps(props: { context: ThemeContext<LinenText>; title: string }) {
  const { context, title } = props;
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
