import { Breadcrumbs, formatDate, Picture, RelatedProducts } from "@modulerjs/storefront-kit";
import type { ContentProps } from "@modulerjs/storefront-kit/theme";
import { ArticleList } from "../parts/article-list.tsx";
import type { LinenText } from "../texts.ts";

/** A legal page, an article or any other page. */
export function Content(props: ContentProps<LinenText>) {
  const { context, page, category, products, suggestions, children } = props;
  const { t, locale } = context;
  const trail = [
    ...(category ? [{ name: category.name, path: `/categories/${category.handle}` }] : []),
    ...(page.kind === "blog" ? [{ name: t("blog.title"), path: "/blog" }] : []),
    { name: page.title, path: `/${page.slug}` },
  ];
  return (
    <>
      <Breadcrumbs items={trail} />
      <article className="prose">
        <h1>{page.title}</h1>
        {page.kind === "blog" && page.publishedAt && (
          <p className="article-date">
            <time dateTime={page.publishedAt}>{formatDate(page.publishedAt, locale, true)}</time>
          </p>
        )}
        {page.hero && (
          <Picture
            src={page.hero.url}
            alt={page.hero.alt}
            width={page.hero.width}
            height={page.hero.height}
            className="article-hero"
            sizes="(min-width: 42rem) 42rem, 100vw"
            loading="eager"
            fetchPriority="high"
          />
        )}
        {children}
        {page.tags.length > 0 && (
          <ul className="article-tags">
            {page.tags.map((tag) => (
              <li key={tag}>{tag}</li>
            ))}
          </ul>
        )}
      </article>
      <RelatedProducts products={products} />
      {suggestions.length > 0 && (
        <section>
          <h2>{t("blog.more")}</h2>
          <ArticleList context={context} articles={suggestions} headingLevel={3} />
        </section>
      )}
    </>
  );
}
