import { Breadcrumbs, formatDate, Picture, RelatedProducts } from "@modulerjs/storefront-kit";
import type { BlogProps, ContentProps } from "@modulerjs/storefront-kit/theme";
import Link from "next/link";
import type { DefaultThemeText } from "./texts.js";

/** Articles with their picture, their title and what they are about. */
export function ArticleList(props: BlogProps<DefaultThemeText> & { headingLevel: 2 | 3 }) {
  const { context, articles, headingLevel } = props;
  const Heading = `h${headingLevel}` as const;
  return (
    <ul className="article-list">
      {articles.map(({ slug, title, description, hero }) => (
        <li key={slug}>
          {hero && (
            <Picture
              src={hero.url}
              // The title says it already.
              alt=""
              width={hero.width}
              height={hero.height}
              sizes="(min-width: 60rem) 25rem, 100vw"
            />
          )}
          <Heading>
            <Link href={context.href(`/${slug}`)}>{title}</Link>
          </Heading>
          {description && <p>{description}</p>}
        </li>
      ))}
    </ul>
  );
}

/** Every article, the most recent first. */
export function Blog({ context, articles }: BlogProps<DefaultThemeText>) {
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

/** A legal page, an article or any other page. */
export function Content(props: ContentProps<DefaultThemeText>) {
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
