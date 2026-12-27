import { categoryView, JsonLd } from "@modulerjs/storefront/server";
import { notFound } from "next/navigation";
import { loadContext, viewMetadata } from "@/lib/pages";
import { store } from "@/lib/storefront";
import { loadTheme } from "@/lib/theme";

type Props = PageProps<"/[locale]/categories/[handle]">;

/** Built at the first visit, then kept and refreshed. */
export const generateStaticParams = () => [];

const load = async (props: Props) =>
  categoryView(store, await loadContext(props), (await props.params).handle);
export const generateMetadata = viewMetadata(load);

/** The first page of a category, in the layout that the theme chooses for it. */
export default async function CategoryPage(props: Props) {
  const theme = await loadTheme();
  const view = await load(props);
  if (!view) notFound();
  const Category = theme.categoryLayout(view.props.category);
  return (
    <>
      <JsonLd data={view.data} />
      <Category {...view.props} />
    </>
  );
}
