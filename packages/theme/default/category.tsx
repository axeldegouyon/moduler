import { Breadcrumbs, Pagination, ProductGrid } from "@modulerjs/storefront-kit";
import type { CategoryProps } from "@modulerjs/storefront-kit/theme";
import type { DefaultThemeText } from "./texts.js";

/** One page of the products of a category. */
export function CategoryLayout(props: CategoryProps<DefaultThemeText>) {
  const { category, products, page, pageCount } = props;
  const path = `/categories/${category.handle}`;
  const { parent } = category;
  return (
    <>
      <Breadcrumbs
        items={[
          ...(parent ? [{ name: parent.name, path: `/categories/${parent.handle}` }] : []),
          { name: category.name, path },
        ]}
      />
      <h1>{category.name}</h1>
      {category.description && <p className="lead">{category.description}</p>}
      <ProductGrid products={products} priorityCount={4} headingLevel={2} />
      <Pagination path={path} page={page} pageCount={pageCount} />
    </>
  );
}
