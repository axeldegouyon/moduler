import { AffiliateLanding } from "@modulerjs/storefront";
import { loadPage, privateMetadata } from "@/lib/pages";

export const generateMetadata = privateMetadata("/r", "affiliate.shop");

/** Built at the first visit, then kept and refreshed. */
export const generateStaticParams = () => [];

/** The page of an affiliate link. */
export default async function AffiliatePage(props: PageProps<"/[locale]/r/[handle]">) {
  await loadPage(props);
  return <AffiliateLanding handle={(await props.params).handle} />;
}
