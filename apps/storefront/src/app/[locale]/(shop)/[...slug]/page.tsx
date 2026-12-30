import { contentView, JsonLd } from "@moduler/storefront/server";
import { notFound } from "next/navigation";
import { loadContext, viewMetadata } from "@/lib/pages";
import { store } from "@/lib/storefront";
import { loadTheme } from "@/lib/theme";

type Props = PageProps<"/[locale]/[...slug]">;

/** Built at the first visit, then kept and refreshed. */
export const generateStaticParams = () => [];

const load = async (props: Props) =>
  contentView(store, await loadContext(props), (await props.params).slug.join("/"));
export const generateMetadata = viewMetadata(load);

/** A page written in the admin: legal pages, articles and any other. */
export default async function ContentPage(props: Props) {
  const { theme } = await loadTheme();
  const view = await load(props);
  if (!view) notFound();
  return (
    <>
      <JsonLd data={view.data} />
      <theme.Content {...view.props} />
    </>
  );
}
