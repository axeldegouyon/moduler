import { WithdrawalPage } from "@modulerjs/storefront-kit";
import { loadPage, privateMetadata } from "@/lib/pages";
import { store } from "@/lib/storefront";

export const generateMetadata = privateMetadata("/withdrawal", "withdrawal.title");

/** The withdrawal function that EU law requires. */
export default async function Page(props: PageProps<"/[locale]/withdrawal">) {
  const { locale, t } = await loadPage(props);
  return (
    <div className="narrow">
      <h1>{t("withdrawal.title")}</h1>
      <WithdrawalPage contactPath={await store.pages.pathOf(locale, "contact")} />
    </div>
  );
}
