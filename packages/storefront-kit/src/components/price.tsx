"use client";

import { useStore } from "../client/store.js";
import type { ProductPrice } from "../data/types.js";

/** A price, with the one before the sale and the lowest of the last 30 days. */
export function Price(props: { price: ProductPrice | null; isFrom?: boolean; showVat?: boolean }) {
  const { price, isFrom, showVat } = props;
  const { t, money } = useStore();
  if (!price) return null;
  const { amount, currency, compareAt, lowestPrior } = price;
  const text = money(amount, currency);
  return (
    <p className="mk-price">
      <span className="mk-price-now">{isFrom ? t("price.from", { price: text }) : text}</span>
      {compareAt && (
        <>
          <span className="mk-visually-hidden">{t("price.was")}</span>
          <s className="mk-price-before">{money(compareAt, currency)}</s>
          <span className="mk-price-saving">
            {t("price.save", { percent: Math.round((1 - amount / compareAt) * 100) })}
          </span>
        </>
      )}
      {lowestPrior !== null && (
        <span className="mk-price-lowest">
          {t("price.lowest", { price: money(lowestPrior, currency) })}
        </span>
      )}
      {showVat && <span className="mk-price-vat">{t("price.vat")}</span>}
    </p>
  );
}
