import { Breadcrumbs } from "@modulerjs/storefront-kit";
import type { BlogProps } from "@modulerjs/storefront-kit/theme";
import { ArticleList } from "../parts/article-list.tsx";
import type { LinenText } from "../texts.ts";

/** Every article, the most recent first. */
export function Blog({ context, articles }: BlogProps<LinenText>) {
  const { t } = context;
  return (
    <>
      <Breadcrumbs items={[{ name: t("blog.title"), path: "/blog" }]} />
      <h1>{t("blog.title")}</h1>
      <p className="lead">{t("blog.description")}</p>
      <ArticleList context={context} articles={articles} headingLevel={2} />
    </>
  );
}
