import { loadPage, privateMetadata } from "@/lib/pages";
import { store } from "@/lib/storefront";
import { loadTheme } from "@/lib/theme";

export const generateMetadata = privateMetadata("/withdrawal", "withdrawal.title");

/** The withdrawal function that EU law requires. */
export default async function Page(props: PageProps<"/[locale]/withdrawal">) {
  const { locale, t } = await loadPage(props);
  const Withdrawal = (await loadTheme()).screens.withdrawal;
  return (
    <div className="narrow">
      <h1>{t("withdrawal.title")}</h1>
      <Withdrawal contactPath={await store.pages.pathOf(locale, "contact")} />
    </div>
  );
}
