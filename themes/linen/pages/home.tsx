import { EmailCapture, Picture, ProductGrid } from "@modulerjs/storefront";
import type { HomeProps } from "@modulerjs/storefront/theme";
import Link from "next/link";
import { ArticleList } from "../parts/article-list.tsx";
import type { LinenText } from "../content/index.ts";

const ARTICLES = 3;
/** The picture of a store that did not choose its own yet. */
const SAMPLE = { url: "/images/hero.webp", alt: "" };

/** The home page: the promise, the categories, the products and the articles. */
export function Home({ context, products, articles }: HomeProps<LinenText>) {
  const { t, href, categories, pictures } = context;
  const hero = pictures["home.hero"] ?? SAMPLE;
  return (
    <>
      <section className="hero">
        <div>
          <h1>{t("home.title")}</h1>
          <p>{t("home.lead")}</p>
          <a href="#products" className="mk-button">
            {t("home.cta")}
          </a>
        </div>
        <div className="hero-media">
          <Picture
            src={hero.url}
            alt={hero.alt}
            fill
            sizes="(min-width: 60rem) 50vw, 100vw"
            loading="eager"
            fetchPriority="high"
          />
        </div>
      </section>
      <section>
        <h2>{t("home.categories")}</h2>
        <ul className="category-list">
          {categories
            .filter((category) => !category.parent)
            .map((category) => (
              <li key={category.id}>
                <Link href={href(`/categories/${category.handle}`)}>
                  <strong>{category.name}</strong>
                  <span>{category.description}</span>
                </Link>
              </li>
            ))}
        </ul>
      </section>
      <section id="products">
        <h2>{t("home.products")}</h2>
        <ProductGrid products={products} />
      </section>
      {articles.length > 0 && (
        <section>
          <h2>{t("home.guides")}</h2>
          <ArticleList context={context} articles={articles.slice(0, ARTICLES)} headingLevel={3} />
        </section>
      )}
      <EmailCapture benefit={t("home.capture")} source="home" />
    </>
  );
}
