"use client";

import Link from "next/link";
import { useState } from "react";
import { ErrorMessage, useTask } from "../client/form.js";
import { useCart, useStore } from "../client/store.js";
import type { Product, ProductSummary, ProductSafety } from "../data/types.js";
import { Price } from "./price.js";
import { Picture } from "./picture.js";

/** The pictures of a product; the first one loads at once. */
export function Gallery({ images, title }: { images: string[]; title: string }) {
  const { t } = useStore();
  const [index, setIndex] = useState(0);
  const current = images[index];
  if (!current) return <div className="mk-gallery-empty" aria-hidden="true" />;
  return (
    <div className="mk-gallery">
      <div className="mk-gallery-main">
        <Picture
          key={current}
          src={current}
          alt={title}
          fill
          sizes="(min-width: 64rem) 50vw, 100vw"
          loading="eager"
          fetchPriority="high"
        />
      </div>
      {images.length > 1 && (
        <ul className="mk-gallery-list">
          {images.map((image, position) => (
            <li key={image}>
              <button
                type="button"
                aria-label={t("product.image", { index: position + 1, count: images.length })}
                aria-current={position === index}
                onClick={() => setIndex(position)}
              >
                <Picture src={image} alt="" width={96} height={96} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Claims an operator approved, with evidence. */
export function Claims({ claims }: { claims: string[] }) {
  if (claims.length === 0) return null;
  return (
    <ul className="mk-claims">
      {claims.map((claim) => (
        <li key={claim}>{claim}</li>
      ))}
    </ul>
  );
}

/** Who makes the product and its warnings, which EU law asks to show before the purchase. */
export function SafetyInfo({ safety }: { safety: ProductSafety | null }) {
  const { t } = useStore();
  if (!safety) return null;
  return (
    <details className="mk-safety">
      <summary>{t("product.safety")}</summary>
      <dl>
        <dt>{t("product.manufacturer")}</dt>
        <dd>
          {safety.manufacturer_name}, {safety.manufacturer_address}
        </dd>
        {safety.responsible_person_name && (
          <>
            <dt>{t("product.responsible")}</dt>
            <dd>
              {safety.responsible_person_name}, {safety.responsible_person_address}
            </dd>
          </>
        )}
        <dt>{t("product.identifier")}</dt>
        <dd>{safety.identifier}</dd>
        {safety.warnings && (
          <>
            <dt>{t("product.warnings")}</dt>
            <dd>{safety.warnings}</dd>
          </>
        )}
      </dl>
    </details>
  );
}

/** What a bundle contains, and what it saves compared with separate purchases. */
export function BundleContent(props: { bundle: Product; products: ProductSummary[] }) {
  const { bundle, products } = props;
  const { t, money, href } = useStore();
  const [variant] = bundle.variants;
  if (!variant || variant.components.length === 0) return null;
  const find = (id: string) => products.find((product) => product.id === id);
  const separate = variant.components.reduce(
    (sum, part) => sum + (find(part.product_id)?.price?.amount ?? Number.NaN) * part.quantity,
    0,
  );
  const saving = separate - (variant.price?.amount ?? 0);
  return (
    <section className="mk-bundle">
      <h2>{t("product.content")}</h2>
      <ul>
        {variant.components.map((part) => {
          const product = find(part.product_id);
          return (
            <li key={part.product_id}>
              {part.quantity} ×{" "}
              {product ? (
                <Link href={href(`/products/${product.handle}`)}>{part.title}</Link>
              ) : (
                part.title
              )}
            </li>
          );
        })}
      </ul>
      {saving > 0 && variant.price && (
        <p className="mk-price-saving">
          {t("product.bundleSave", { amount: money(saving, variant.price.currency) })}
        </p>
      )}
    </section>
  );
}

/** A small offer near the price: a bundle that contains the product. */
export function BundleUpsell({ bundle }: { bundle: Product }) {
  const { t, href } = useStore();
  const { add } = useCart();
  const [variant] = bundle.variants;
  const task = useTask(() => add({ variantId: variant!.id }));
  if (!variant?.inStock) return null;
  return (
    <aside className="mk-upsell">
      <h2>{t("product.bundleTitle")}</h2>
      <Link href={href(`/products/${bundle.handle}`)}>{bundle.title}</Link>
      <Price price={variant.price} />
      <button
        type="button"
        className="mk-button-secondary"
        disabled={task.isRunning}
        onClick={() => void task.run()}
      >
        {t("product.addToCart")}
      </button>
      <ErrorMessage>{task.error}</ErrorMessage>
    </aside>
  );
}
