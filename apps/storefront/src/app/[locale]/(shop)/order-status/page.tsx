import { OrderStatusPage } from "@modulerjs/storefront";
import { loadPage, privateMetadata } from "@/lib/pages";

export const generateMetadata = privateMetadata("/order-status", "status.title");

/** Where an order is, for guests too. */
export default async function Page(props: PageProps<"/[locale]/order-status">) {
  const { t } = await loadPage(props);
  return (
    <div className="narrow">
      <h1>{t("status.title")}</h1>
      <OrderStatusPage />
    </div>
  );
}
