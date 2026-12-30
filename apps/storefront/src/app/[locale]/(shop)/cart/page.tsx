import { loadPage, privateMetadata } from "@/lib/pages";
import { loadTheme } from "@/lib/theme";

export const generateMetadata = privateMetadata("/cart", "cart.title");

/** The cart, also opened by the link of a reminder email. */
export default async function Page(props: PageProps<"/[locale]/cart">) {
  const { t } = await loadPage(props);
  const Cart = (await loadTheme()).screens.cart;
  return (
    <div className="narrow">
      <h1>{t("cart.title")}</h1>
      <Cart />
    </div>
  );
}
