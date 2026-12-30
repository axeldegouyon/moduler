import { categoryView, JsonLd } from "@moduler/storefront/server";
import { notFound } from "next/navigation";
import { loadContext, viewMetadata } from "@/lib/pages";
import { store } from "@/lib/storefront";
import { loadTheme } from "@/lib/theme";

type Props = PageProps<"/[locale]/categories/[path]/page/[page]">;

/** Built at the first visit, then kept and refreshed. */
export const generateStaticParams = () => [];

const load = async (props: Props) => {
  const { path, page } = await props.params;
  return categoryView(store, await loadContext(props), path, Number(page));
};
export const generateMetadata = viewMetadata(load);

/** The next pages of a category. */
export default async function CategoryNextPage(props: Props) {
  const { theme } = await loadTheme();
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
