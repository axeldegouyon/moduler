import { RelatedProducts } from "@modulerjs/storefront-kit";
import type { AfterPurchaseProps } from "@modulerjs/storefront-kit/theme";
import { UsageSteps } from "../parts/usage-steps.tsx";
import type { LinenText } from "../texts.ts";

/** Says how to use the products, and suggests one that goes with them. */
export function AfterPurchase({ context, products }: AfterPurchaseProps<LinenText>) {
  const { t } = context;
  return (
    <>
      <UsageSteps context={context} title={t("confirmation.howTitle")} />
      <RelatedProducts products={products} title={t("confirmation.next")} />
    </>
  );
}
