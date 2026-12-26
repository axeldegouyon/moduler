import { Breadcrumbs, RelatedProducts } from "@modulerjs/storefront-kit";
import {
  breadcrumbsData,
  JsonLd,
  PageContent,
  pageMetadata,
} from "@modulerjs/storefront-kit/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadPage } from "@/lib/pages";
import { store } from "@/lib/storefront";

type Props = PageProps<"/[locale]/[...slug]">;

/** Built at the first visit, then kept and refreshed. */
export const generateStaticParams = () => [];

/** @param props The props of the page. @returns The file of `store/content` it shows. */
async function loadContent(props: Props) {
  const { locale, t } = await loadPage(props);
  const slug = (await props.params).slug.join("/");
  return { locale, t, page: store.pages.find(locale, slug) };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { locale, page } = await loadContent(props);
  if (!page) return {};
  const { title, description, slug } = page;
  const locales = store.base.locales.filter((other) => store.pages.find(other, slug));
  return pageMetadata(await store.readConfig(), {
    locale,
    path: `/${slug}`,
    title,
    description,
    locales,
  });
}

/** A page of the store's content: legal pages, guides and any other. */
export default async function ContentPage(props: Props) {
  const { locale, t, page } = await loadContent(props);
  if (!page) notFound();
  const { catalog } = store;
  const config = await store.readConfig();
  const category = page.category ? await catalog.getCategory(page.category, locale) : null;
  const products = await Promise.all(
    page.products.map((handle) => catalog.getProduct(handle, locale)),
  );
  const trail = [
    ...(category ? [{ name: category.name, path: `/categories/${category.handle}` }] : []),
    { name: page.title, path: `/${page.slug}` },
  ];
  return (
    <>
      <JsonLd
        data={breadcrumbsData(config, locale, [{ name: t("common.home"), path: "/" }, ...trail])}
      />
      <Breadcrumbs items={trail} />
      <article className="prose">
        <h1>{page.title}</h1>
        <PageContent page={page} catalog={catalog} config={config} />
      </article>
      <RelatedProducts products={products.filter((product) => product !== null)} />
    </>
  );
}
