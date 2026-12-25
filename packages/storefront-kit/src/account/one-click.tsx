"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { stripeClient } from "../checkout/stripe-client.js";
import { storeApi } from "../client/api.js";
import { ErrorMessage, useTask } from "../client/form.js";
import { useCart, useStore } from "../client/store.js";
import type { CardPayment, OneClickSummary, PlacedOrder } from "../data/types.js";
import { countryName } from "../client/format.js";
import { trackPurchase } from "../tracking/track.js";
import { useCardName } from "./account.js";

/**
 * Pay with a saved card, showing the bank's confirmation in place when it asks for one.
 *
 * @param publishableKey The store's Stripe key.
 * @param pay Asks the server to pay; asking again never charges twice.
 * @returns The order, or null when the bank refused.
 */
export async function payWithSavedCard(
  publishableKey: string,
  pay: () => Promise<CardPayment>,
): Promise<PlacedOrder | null> {
  const first = await pay();
  if (first.status === "PAID") return first.order;
  const stripe = await stripeClient(publishableKey);
  const { error } = await stripe!.handleNextAction({ clientSecret: first.client_secret });
  if (error) return null;
  const second = await pay();
  return second.status === "PAID" ? second.order : null;
}

/**
 * Buys with the default address and a saved card. One tap opens a summary, and the button
 * of the summary places the order.
 *
 * @param props What is bought.
 */
export function OneClickBuy({ items }: { items: { variant_id: string; quantity: number }[] }) {
  const { t, locale, money, href, config } = useStore();
  const { isSignedIn } = useCart();
  const router = useRouter();
  const nameOf = useCardName();
  const dialog = useRef<HTMLDialogElement>(null);
  const [summary, setSummary] = useState<OneClickSummary | null>(null);
  const [cardId, setCardId] = useState("");
  const [hasFailed, setFailed] = useState(false);

  const preparation = useTask(
    async () => {
      const answer = await storeApi<OneClickSummary>("one-click", {
        method: "POST",
        body: { items },
      });
      setFailed(false);
      setCardId(answer.cards[0]!.id);
      setSummary(answer);
    },
    (error) =>
      error.status >= 400 && error.status < 500 && error.status !== 429
        ? t("oneClick.unavailable")
        : undefined,
  );
  const payment = useTask(
    async () => {
      const order = await payWithSavedCard(config.stripe!.publishableKey, () =>
        storeApi(`one-click/${summary!.cart.id}/pay`, {
          method: "POST",
          body: { card_id: cardId },
        }),
      );
      setFailed(!order);
      if (!order) return;
      trackPurchase(order);
      router.push(new URL(order.status_url).pathname + new URL(order.status_url).hash);
    },
    (error) => (error.status === 400 ? t("oneClick.failed") : undefined),
  );
  useEffect(() => {
    if (summary) dialog.current?.showModal();
  }, [summary]);

  if (!config.flags.oneClickBuy || !isSignedIn) return null;
  const cart = summary?.cart;
  return (
    <div className="mk-one-click">
      <button
        type="button"
        className="mk-button-secondary"
        disabled={preparation.isRunning}
        onClick={() => void preparation.run()}
      >
        {t("oneClick.buy")}
      </button>
      <ErrorMessage>{preparation.error}</ErrorMessage>
      {cart && (
        <dialog
          ref={dialog}
          className="mk-dialog"
          aria-label={t("oneClick.title")}
          onClose={() => setSummary(null)}
        >
          <h2>{t("oneClick.title")}</h2>
          <ul>
            {cart.items.map((item) => (
              <li key={`${item.title}-${item.variant_title}`}>
                {item.quantity} × {item.title} – {money(item.total, cart.currency_code)}
              </li>
            ))}
          </ul>
          <dl>
            <dt>{t("oneClick.deliver")}</dt>
            <dd>
              {cart.address.name}, {cart.address.address_1}, {cart.address.postal_code}{" "}
              {cart.address.city}, {countryName(cart.address.country, locale)}
            </dd>
            <dt>{cart.shipping_method}</dt>
            <dd>{money(cart.shipping_total, cart.currency_code)}</dd>
            <dt>{t("cart.total")}</dt>
            <dd>
              <strong>{money(cart.total, cart.currency_code)}</strong>
            </dd>
          </dl>
          <label>
            {t("oneClick.card")}{" "}
            <select value={cardId} onChange={(event) => setCardId(event.target.value)}>
              {summary.cards.map((card) => (
                <option key={card.id} value={card.id}>
                  {nameOf(card)}
                </option>
              ))}
            </select>
          </label>
          <ErrorMessage>{payment.error ?? (hasFailed && t("oneClick.failed"))}</ErrorMessage>
          {(hasFailed || payment.error) && (
            <Link href={href("/checkout")}>{t("oneClick.checkout")}</Link>
          )}
          <button
            type="button"
            className="mk-button"
            disabled={payment.isRunning}
            onClick={() => void payment.run()}
          >
            {t("oneClick.pay")}
          </button>
          <button type="button" className="mk-link" onClick={() => dialog.current?.close()}>
            {t("common.cancel")}
          </button>
        </dialog>
      )}
    </div>
  );
}
