import { AffiliatePortal } from "@modulerjs/storefront";
import { loadPage, privateMetadata } from "@/lib/pages";

export const generateMetadata = privateMetadata("/affiliates", "affiliate.totals");

/** What an affiliate earned, and how they are paid. */
export default async function Page(props: PageProps<"/[locale]/affiliates">) {
  const { t } = await loadPage(props);
  return (
    <div className="narrow">
      <h1>{t("affiliate.totals")}</h1>
      <AffiliatePortal />
    </div>
  );
}
