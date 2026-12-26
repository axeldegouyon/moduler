import { pageMetadata } from "@modulerjs/storefront-kit/server";
import type { Metadata } from "next";
import { loadPage } from "@/lib/pages";
import { store } from "@/lib/storefront";
import { CategoryView } from "@/views/category";

type Props = PageProps<"/[locale]/categories/[handle]/page/[page]">;

/** Built at the first visit, then kept and refreshed. */
export const generateStaticParams = () => [];

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { locale } = await loadPage(props);
  const { handle, page } = await props.params;
  const category = await store.catalog.getCategory(handle, locale);
  if (!category) return {};
  return pageMetadata(await store.readConfig(), {
    locale,
    path: `/categories/${handle}/page/${page}`,
    title: `${category.name} (${page})`,
    description: category.description,
  });
}

/** The next pages of a category. */
export default async function CategoryNextPage(props: Props) {
  const { locale } = await loadPage(props);
  const { handle, page } = await props.params;
  return <CategoryView handle={handle} locale={locale} page={Number(page)} />;
}
