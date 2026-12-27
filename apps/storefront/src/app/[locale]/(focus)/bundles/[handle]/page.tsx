import { landingView } from "@modulerjs/storefront/server";
import { notFound } from "next/navigation";
import { loadContext, viewMetadata } from "@/lib/pages";
import { store } from "@/lib/storefront";
import { loadTheme } from "@/lib/theme";

type Props = PageProps<"/[locale]/bundles/[handle]">;

/** Built at the first visit, then kept and refreshed. */
export const generateStaticParams = () => [];

const load = async (props: Props) =>
  landingView(store, await loadContext(props), (await props.params).handle);
export const generateMetadata = viewMetadata(load);

/** The landing page of a bundle, for emails and other warm traffic. */
export default async function BundlePage(props: Props) {
  const theme = await loadTheme();
  const view = await load(props);
  if (!view) notFound();
  return <theme.Landing {...view.props} />;
}
