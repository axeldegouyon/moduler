import { Picture } from "@modulerjs/storefront";
import type { BlogProps } from "@modulerjs/storefront/theme";
import Link from "next/link";
import type { LinenText } from "../content/index.ts";

/** Articles with their picture, their title and what they are about. */
export function ArticleList(props: BlogProps<LinenText> & { headingLevel: 2 | 3 }) {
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
