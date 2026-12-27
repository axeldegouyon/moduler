import { categoryView, JsonLd } from "@modulerjs/storefront-kit/server";
import { notFound } from "next/navigation";
import { loadContext, viewMetadata } from "@/lib/pages";
import { store } from "@/lib/storefront";
import { theme } from "@/lib/theme";

type Props = PageProps<"/[locale]/categories/[handle]/page/[page]">;

/** Built at the first visit, then kept and refreshed. */
export const generateStaticParams = () => [];

const load = async (props: Props) => {
  const { handle, page } = await props.params;
  return categoryView(store, await loadContext(props), handle, Number(page));
};
export const generateMetadata = viewMetadata(load);

/** The next pages of a category. */
export default async function CategoryNextPage(props: Props) {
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
