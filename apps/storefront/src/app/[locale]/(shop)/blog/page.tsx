import { blogView, JsonLd } from "@modulerjs/storefront-kit/server";
import { notFound } from "next/navigation";
import { loadContext, viewMetadata } from "@/lib/pages";
import { store } from "@/lib/storefront";
import { theme } from "@/lib/theme";

type Props = PageProps<"/[locale]/blog">;

const load = async (props: Props) => {
  const context = await loadContext(props);
  const { t } = context;
  return blogView(store, context, { title: t("blog.title"), description: t("blog.description") });
};
export const generateMetadata = viewMetadata(load);

/** Every article: a new one shows by itself. */
export default async function BlogPage(props: Props) {
  const view = await load(props);
  if (!view) notFound();
  return (
    <>
      <JsonLd data={view.data} />
      <theme.Blog {...view.props} />
    </>
  );
}
