import { contentView, JsonLd } from "@modulerjs/storefront-kit/server";
import { notFound } from "next/navigation";
import { loadContext, viewMetadata } from "@/lib/pages";
import { store } from "@/lib/storefront";
import { theme } from "@/lib/theme";

type Props = PageProps<"/[locale]/[...slug]">;

/** Built at the first visit, then kept and refreshed. */
export const generateStaticParams = () => [];

const load = async (props: Props) =>
  contentView(store, await loadContext(props), (await props.params).slug.join("/"));
export const generateMetadata = viewMetadata(load);

/** A page written in the admin or in `store/content`: legal pages, articles and any other. */
export default async function ContentPage(props: Props) {
  const view = await load(props);
  if (!view) notFound();
  return (
    <>
      <JsonLd data={view.data} />
      <theme.Content {...view.props} />
    </>
  );
}
