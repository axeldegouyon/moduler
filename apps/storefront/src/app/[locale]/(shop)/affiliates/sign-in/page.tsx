import { SignInPage } from "@modulerjs/storefront";
import { loadPage, privateMetadata } from "@/lib/pages";

export const generateMetadata = privateMetadata("/affiliates/sign-in", "affiliate.signIn");

/** Sign in as an affiliate. */
export default async function Page(props: PageProps<"/[locale]/affiliates/sign-in">) {
  const { t } = await loadPage(props);
  return (
    <div className="narrow">
      <h1>{t("affiliate.signIn")}</h1>
      <SignInPage actor="affiliate" nextPath="/affiliates" />
    </div>
  );
}
