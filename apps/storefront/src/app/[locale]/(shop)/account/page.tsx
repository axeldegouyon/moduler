import { loadPage, privateMetadata } from "@/lib/pages";
import { loadTheme } from "@/lib/theme";

export const generateMetadata = privateMetadata("/account", "account.title");

/** Orders, addresses and cards of a customer, and what the modules add. */
export default async function Page(props: PageProps<"/[locale]/account">) {
  const { t } = await loadPage(props);
  const Account = (await loadTheme()).screens.account;
  return (
    <div className="narrow">
      <h1>{t("account.title")}</h1>
      <Account />
    </div>
  );
}
