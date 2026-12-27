import { SubscriptionLinkPage } from "@modulerjs/storefront";
import { loadPage, privateMetadata } from "@/lib/pages";

export const generateMetadata = privateMetadata("/subscription", "account.subscriptions");

/** One subscription, opened by the link of an email. */
export default async function Page(props: PageProps<"/[locale]/subscription">) {
  const { t } = await loadPage(props);
  return (
    <div className="narrow">
      <h1>{t("account.subscriptions")}</h1>
      <SubscriptionLinkPage />
    </div>
  );
}
