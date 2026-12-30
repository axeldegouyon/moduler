import { loadPage, privateMetadata } from "@/lib/pages";
import { store } from "@/lib/storefront";
import { loadTheme } from "@/lib/theme";

export const generateMetadata = privateMetadata("/checkout", "checkout.title");

/** The checkout, on one page and without an account. */
export default async function CheckoutPage(props: PageProps<"/[locale]/checkout">) {
  const { locale, t } = await loadPage(props);
  const Checkout = (await loadTheme()).screens.checkout;
  return (
    <>
      <h1>{t("checkout.title")}</h1>
      <Checkout termsPath={await store.pages.pathOf(locale, "terms")} />
    </>
  );
}
