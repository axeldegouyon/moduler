import { JsonLd, productView } from "@modulerjs/storefront-kit/server";
import { notFound } from "next/navigation";
import { loadContext, viewMetadata } from "@/lib/pages";
import { store } from "@/lib/storefront";
import { theme } from "@/lib/theme";

type Props = PageProps<"/[locale]/products/[handle]">;

/** Built at the first visit, then kept and refreshed. */
export const generateStaticParams = () => [];

const load = async (props: Props) =>
  productView(store, await loadContext(props), (await props.params).handle);
export const generateMetadata = viewMetadata(load);

/** A product, in the layout that the theme chooses for it. */
export default async function ProductPage(props: Props) {
  const view = await load(props);
  if (!view) notFound();
  const Product = theme.productLayout(view.props.product);
  return (
    <>
      <JsonLd data={view.data} />
      <Product {...view.props} />
    </>
  );
}
