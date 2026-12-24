"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useStore } from "../client/store.js";
import type { ProductSummary } from "../data/types.js";
import { Price } from "./price.js";
import { Picture } from "./picture.js";

/** A product in a list; the whole card leads to its page. */
export function ProductCard(props: {
  product: ProductSummary;
  /** Load the image at once, for the first cards of a page. */
  isPriority?: boolean;
  headingLevel?: 2 | 3;
}) {
  const { product, isPriority, headingLevel = 3 } = props;
  const { t, href } = useStore();
  const Heading = `h${headingLevel}` as const;
  return (
    <article className="mk-card">
      <div className="mk-card-media">
        {product.image && (
          <Picture
            src={product.image}
            alt=""
            fill
            sizes="(min-width: 64rem) 25vw, 50vw"
            {...(isPriority && { loading: "eager", fetchPriority: "high" })}
          />
        )}
      </div>
      <Heading className="mk-card-title">
        <Link href={href(`/products/${product.handle}`)}>{product.title}</Link>
      </Heading>
      {product.subtitle && <p className="mk-card-subtitle">{product.subtitle}</p>}
      <Price price={product.price} isFrom={product.hasSeveralPrices} />
      {!product.inStock && <p className="mk-card-stock">{t("product.soldOut")}</p>}
    </article>
  );
}

/** A grid of products. */
export function ProductGrid(props: {
  products: ProductSummary[];
  /** How many images are visible without scrolling. */
  priorityCount?: number;
  headingLevel?: 2 | 3;
}) {
  const { products, priorityCount = 0, headingLevel } = props;
  const { t } = useStore();
  if (products.length === 0) return <p>{t("product.none")}</p>;
  return (
    <ul className="mk-grid">
      {products.map((product, index) => (
        <li key={product.id}>
          <ProductCard
            product={product}
            isPriority={index < priorityCount}
            headingLevel={headingLevel}
          />
        </li>
      ))}
    </ul>
  );
}

/** Products from the same category, or the next logical purchase. */
export function RelatedProducts(props: { products: ProductSummary[]; title?: ReactNode }) {
  const { t } = useStore();
  if (props.products.length === 0) return null;
  return (
    <section className="mk-related">
      <h2>{props.title ?? t("product.related")}</h2>
      <ProductGrid products={props.products} />
    </section>
  );
}

/** Where the page is in the store. */
export function Breadcrumbs(props: { items: { name: string; path: string }[] }) {
  const { t, href } = useStore();
  const items = [{ name: t("common.home"), path: "/" }, ...props.items];
  return (
    <nav aria-label={t("common.breadcrumbs")} className="mk-breadcrumbs">
      <ol>
        {items.map((item, index) => (
          <li key={item.path}>
            {index === items.length - 1 ? (
              <span aria-current="page">{item.name}</span>
            ) : (
              <Link href={href(item.path)}>{item.name}</Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Links to the other pages of a list. */
export function Pagination(props: { path: string; page: number; pageCount: number }) {
  const { path, page, pageCount } = props;
  const { t, href } = useStore();
  if (pageCount <= 1) return null;
  const link = (target: number) => href(target === 1 ? path : `${path}/page/${target}`);
  return (
    <nav className="mk-pagination" aria-label={`${page} / ${pageCount}`}>
      {page > 1 && (
        <Link rel="prev" href={link(page - 1)}>
          {t("common.previous")}
        </Link>
      )}
      <span>
        {page} / {pageCount}
      </span>
      {page < pageCount && (
        <Link rel="next" href={link(page + 1)}>
          {t("common.next")}
        </Link>
      )}
    </nav>
  );
}
