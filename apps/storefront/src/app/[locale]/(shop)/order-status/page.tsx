import { loadPage, privateMetadata } from "@/lib/pages";
import { loadTheme } from "@/lib/theme";

export const generateMetadata = privateMetadata("/order-status", "status.title");

/** Where an order is, for guests too. */
export default async function Page(props: PageProps<"/[locale]/order-status">) {
  const { t } = await loadPage(props);
  const OrderStatus = (await loadTheme()).screens["order-status"];
  return (
    <div className="narrow">
      <h1>{t("status.title")}</h1>
      <OrderStatus />
    </div>
  );
}
