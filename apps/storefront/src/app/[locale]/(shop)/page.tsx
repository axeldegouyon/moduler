import { homeView } from "@moduler/storefront/server";
import { loadContext, viewMetadata } from "@/lib/pages";
import { store } from "@/lib/storefront";
import { loadTheme } from "@/lib/theme";

type Props = PageProps<"/[locale]">;

const load = async (props: Props) => homeView(store, await loadContext(props));
export const generateMetadata = viewMetadata(load);

/** The home page. */
export default async function HomePage(props: Props) {
  const { theme } = await loadTheme();
  return <theme.Home {...(await load(props)).props} />;
}
