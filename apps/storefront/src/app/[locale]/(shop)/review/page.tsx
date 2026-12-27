import { ReviewFormPage } from "@modulerjs/storefront";
import { loadPage, privateMetadata } from "@/lib/pages";

export const generateMetadata = privateMetadata("/review", "reviews.formTitle");

/** The review form, opened by the link of an email. */
export default async function Page(props: PageProps<"/[locale]/review">) {
  const { t } = await loadPage(props);
  return (
    <div className="narrow">
      <h1>{t("reviews.formTitle")}</h1>
      <ReviewFormPage />
    </div>
  );
}
