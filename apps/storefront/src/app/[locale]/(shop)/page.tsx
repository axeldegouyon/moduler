import { EmailCapture, Picture, ProductGrid } from "@modulerjs/storefront-kit";
import { isGuide, pageMetadata } from "@modulerjs/storefront-kit/server";
import type { Metadata } from "next";
import Link from "next/link";
import { loadPage } from "@/lib/pages";
import { store } from "@/lib/storefront";

type Props = PageProps<"/[locale]">;

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { locale, t } = await loadPage(props);
  return pageMetadata(await store.readConfig(), {
    locale,
    path: "/",
    title: t("home.title"),
    description: t("home.description"),
  });
}

/** The home page: the promise, the categories, the products and the guides. */
export default async function HomePage(props: Props) {
  const { locale, t } = await loadPage(props);
  const [categories, { products }] = await Promise.all([
    store.catalog.listCategories(locale),
    store.catalog.listProducts(locale, { limit: 8 }),
  ]);
  const guides = store.pages.list(locale).filter((page) => isGuide(page.kind));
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
            src="/images/hero.webp"
            alt=""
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
                <Link href={`/${locale}/categories/${category.handle}`}>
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
      {guides.length > 0 && (
        <section>
          <h2>{t("home.guides")}</h2>
          <ul className="guide-list">
            {guides.map((guide) => (
              <li key={guide.slug}>
                <Link href={`/${locale}/${guide.slug}`}>{guide.title}</Link>
                <p>{guide.description}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
      <EmailCapture benefit={t("home.capture")} source="home" />
    </>
  );
}
