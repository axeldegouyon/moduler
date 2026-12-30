import { loadPage, privateMetadata } from "@/lib/pages";
import { loadTheme } from "@/lib/theme";

export const generateMetadata = privateMetadata("/account/sign-in", "signIn.title");

/** Sign in with a link sent by email. */
export default async function Page(props: PageProps<"/[locale]/account/sign-in">) {
  const { t } = await loadPage(props);
  const SignIn = (await loadTheme()).screens["sign-in"];
  return (
    <div className="narrow">
      <h1>{t("signIn.title")}</h1>
      <SignIn nextPath="/account" />
    </div>
  );
}
