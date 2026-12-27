import { pageMetadata } from "@modulerjs/storefront-kit/server";
import type { Metadata } from "next";
import { loadPage } from "@/lib/pages";
import { store } from "@/lib/storefront";
import { CategoryView } from "@/views/category";

type Props = PageProps<"/[locale]/categories/[handle]">;

/** Built at the first visit, then kept and refreshed. */
export const generateStaticParams = () => [];

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { locale } = await loadPage(props);
  const category = await store.catalog.getCategory((await props.params).handle, locale);
  if (!category) return {};
  return pageMetadata(await store.readConfig(), {
    locale,
    path: `/categories/${category.handle}`,
    title: category.name,
    description: category.description,
  });
}

/** The first page of a category. */
export default async function CategoryPage(props: Props) {
  const { locale } = await loadPage(props);
  return <CategoryView handle={(await props.params).handle} locale={locale} page={1} />;
}
