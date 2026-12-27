import { Checkout } from "@modulerjs/storefront-kit";
import { loadPage, paymentMethods, privateMetadata } from "@/lib/pages";
import { store } from "@/lib/storefront";

export const generateMetadata = privateMetadata("/checkout", "checkout.title");

/** The checkout, on one page and without an account. */
export default async function CheckoutPage(props: PageProps<"/[locale]/checkout">) {
  const { locale, t } = await loadPage(props);
  return (
    <>
      <h1>{t("checkout.title")}</h1>
      <Checkout
        paymentMethods={paymentMethods()}
        termsPath={await store.pages.pathOf(locale, "terms")}
      />
    </>
  );
}
