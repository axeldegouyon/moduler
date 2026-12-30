import { articlesView, JsonLd } from "@moduler/storefront/server";
import { notFound } from "next/navigation";
import { loadContext, viewMetadata } from "@/lib/pages";
import { store } from "@/lib/storefront";
import { loadTheme } from "@/lib/theme";

type Props = PageProps<"/[locale]/article">;

const load = async (props: Props) => articlesView(store, await loadContext(props));
export const generateMetadata = viewMetadata(load);

/** Every article: a new one shows by itself. */
export default async function ArticlesPage(props: Props) {
  const { theme } = await loadTheme();
  const view = await load(props);
  if (!view) notFound();
  return (
    <>
      <JsonLd data={view.data} />
      <theme.Articles {...view.props} />
    </>
  );
}
