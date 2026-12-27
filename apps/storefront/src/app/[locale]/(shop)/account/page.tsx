import { AccountPage } from "@modulerjs/storefront";
import { loadPage, privateMetadata } from "@/lib/pages";

export const generateMetadata = privateMetadata("/account", "account.title");

/** Orders, addresses, cards and subscriptions of a customer. */
export default async function Page(props: PageProps<"/[locale]/account">) {
  const { t } = await loadPage(props);
  return (
    <div className="narrow">
      <h1>{t("account.title")}</h1>
      <AccountPage />
    </div>
  );
}
