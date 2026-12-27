import { CheckoutReturn } from "@modulerjs/storefront";
import { loadPage, privateMetadata } from "@/lib/pages";

export const generateMetadata = privateMetadata("/checkout/return", "checkout.title");

/** Where a bank sends the customer back to. */
export default async function CheckoutReturnPage(props: PageProps<"/[locale]/checkout/return">) {
  const { t } = await loadPage(props);
  return (
    <>
      <h1>{t("checkout.title")}</h1>
      <CheckoutReturn />
    </>
  );
}
