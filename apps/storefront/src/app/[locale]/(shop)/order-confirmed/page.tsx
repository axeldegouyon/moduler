import { loadContext, privateMetadata } from "@/lib/pages";
import { store } from "@/lib/storefront";
import { loadTheme } from "@/lib/theme";

export const generateMetadata = privateMetadata("/order-confirmed", "confirmation.title");

/** Thanks the customer, then shows what the theme has for after an order. */
export default async function OrderConfirmedPage(props: PageProps<"/[locale]/order-confirmed">) {
  const { theme, screens } = await loadTheme();
  const OrderConfirmation = screens["order-confirmed"];
  const context = await loadContext(props);
  const { products } = await store.catalog.listProducts(context.locale, { limit: 1 });
  return (
    <>
      <OrderConfirmation />
      <theme.AfterPurchase context={context} products={products} />
    </>
  );
}
