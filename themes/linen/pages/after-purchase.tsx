import { RelatedProducts } from "@modulerjs/storefront";
import type { AfterPurchaseProps } from "@modulerjs/storefront/theme";
import { UsageSteps } from "../parts/usage-steps.tsx";
import type { LinenText } from "../content/index.ts";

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
