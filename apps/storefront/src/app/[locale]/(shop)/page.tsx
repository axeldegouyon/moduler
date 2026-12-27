import { homeView } from "@modulerjs/storefront-kit/server";
import { loadContext, viewMetadata } from "@/lib/pages";
import { store } from "@/lib/storefront";
import { theme } from "@/lib/theme";

type Props = PageProps<"/[locale]">;

const load = async (props: Props) => {
  const context = await loadContext(props);
  const { t } = context;
  return homeView(store, context, { title: t("home.title"), description: t("home.description") });
};
export const generateMetadata = viewMetadata(load);

/** The home page. */
export default async function HomePage(props: Props) {
  return <theme.Home {...(await load(props)).props} />;
}
