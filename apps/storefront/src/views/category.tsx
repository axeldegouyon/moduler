import { Breadcrumbs, Pagination, ProductGrid } from "@modulerjs/storefront-kit";
import { breadcrumbsData, JsonLd } from "@modulerjs/storefront-kit/server";
import { notFound } from "next/navigation";
import { store } from "@/lib/storefront";
import { textsOf } from "@/lib/texts";

const PAGE_SIZE = 24;

/** One page of the products of a category. */
export async function CategoryView(props: { handle: string; locale: string; page: number }) {
  const { handle, locale, page } = props;
  const category = await store.catalog.getCategory(handle, locale);
  if (!category || !Number.isInteger(page) || page < 1) notFound();
  const { products, count } = await store.catalog.listProducts(locale, {
    categoryId: category.id,
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  });
  const pageCount = Math.max(1, Math.ceil(count / PAGE_SIZE));
  if (page > pageCount) notFound();
  const path = `/categories/${handle}`;
  const trail = [
    ...(category.parent
      ? [{ name: category.parent.name, path: `/categories/${category.parent.handle}` }]
      : []),
    { name: category.name, path },
  ];
  const { t } = textsOf(locale);
  return (
    <>
      <JsonLd
        data={breadcrumbsData(store.base, locale, [
          { name: t("common.home"), path: "/" },
          ...trail,
        ])}
      />
      <Breadcrumbs items={trail} />
      <h1>{category.name}</h1>
      {category.description && <p className="lead">{category.description}</p>}
      <ProductGrid products={products} priorityCount={4} headingLevel={2} />
      <Pagination path={path} page={page} pageCount={pageCount} />
    </>
  );
}
