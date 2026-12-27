import { blogView, JsonLd } from "@modulerjs/storefront/server";
import { notFound } from "next/navigation";
import { loadContext, viewMetadata } from "@/lib/pages";
import { store } from "@/lib/storefront";
import { loadTheme } from "@/lib/theme";

type Props = PageProps<"/[locale]/blog">;

const load = async (props: Props) => blogView(store, await loadContext(props));
export const generateMetadata = viewMetadata(load);

/** Every article: a new one shows by itself. */
export default async function BlogPage(props: Props) {
  const theme = await loadTheme();
  const view = await load(props);
  if (!view) notFound();
  return (
    <>
      <JsonLd data={view.data} />
      <theme.Blog {...view.props} />
    </>
  );
}
