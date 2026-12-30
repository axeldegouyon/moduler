import { loadPage, privateMetadata } from "@/lib/pages";
import { loadTheme } from "@/lib/theme";

export const generateMetadata = privateMetadata("/checkout/return", "checkout.title");

/** Where a bank sends the customer back to. */
export default async function CheckoutReturnPage(props: PageProps<"/[locale]/checkout/return">) {
  const { t } = await loadPage(props);
  const CheckoutReturn = (await loadTheme()).screens["checkout-return"];
  return (
    <>
      <h1>{t("checkout.title")}</h1>
      <CheckoutReturn />
    </>
  );
}
