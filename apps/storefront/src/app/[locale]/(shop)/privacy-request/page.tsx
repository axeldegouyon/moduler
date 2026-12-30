import { loadPage, privateMetadata } from "@/lib/pages";
import { loadTheme } from "@/lib/theme";

export const generateMetadata = privateMetadata("/privacy-request", "privacy.title");

/** A copy or the deletion of personal data. */
export default async function Page(props: PageProps<"/[locale]/privacy-request">) {
  const { t } = await loadPage(props);
  const PrivacyRequest = (await loadTheme()).screens["privacy-request"];
  return (
    <div className="narrow">
      <h1>{t("privacy.title")}</h1>
      <PrivacyRequest />
    </div>
  );
}
