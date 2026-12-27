import { CartPage } from "@modulerjs/storefront";
import { loadPage, privateMetadata } from "@/lib/pages";

export const generateMetadata = privateMetadata("/cart", "cart.title");

/** The cart, also opened by the link of a reminder email. */
export default async function Page(props: PageProps<"/[locale]/cart">) {
  const { t } = await loadPage(props);
  return (
    <div className="narrow">
      <h1>{t("cart.title")}</h1>
      <CartPage />
    </div>
  );
}
