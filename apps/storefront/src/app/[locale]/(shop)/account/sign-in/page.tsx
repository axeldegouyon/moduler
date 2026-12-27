import { SignInPage } from "@modulerjs/storefront";
import { loadPage, privateMetadata } from "@/lib/pages";

export const generateMetadata = privateMetadata("/account/sign-in", "signIn.title");

/** Sign in with a link sent by email. */
export default async function Page(props: PageProps<"/[locale]/account/sign-in">) {
  const { t } = await loadPage(props);
  return (
    <div className="narrow">
      <h1>{t("signIn.title")}</h1>
      <SignInPage nextPath="/account" />
    </div>
  );
}
