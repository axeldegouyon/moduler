"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AddressFields } from "../checkout/checkout.js";
import { storeApi } from "../client/api.js";
import { ErrorMessage, Form, Status, useErrorText, useTask } from "../client/form.js";
import { useCart, useStore } from "../client/store.js";
import type { Account, AccountOrder, Cart, SavedAddress, SavedCard } from "../data/types.js";
import { countryName } from "../client/format.js";
import { OneClickBuy } from "./one-click.js";
import { SignOutButton } from "./sign-in.js";
import { SubscriptionCard } from "../subscriptions/subscriptions.js";

/** @param card A saved card. @returns Its expiry, for example `04/30`. */
const expiryOf = (card: SavedCard) =>
  `${String(card.exp_month).padStart(2, "0")}/${String(card.exp_year).slice(-2)}`;

/** @returns A function that names a card with its brand, last digits and expiry. */
export function useCardName(): (card: SavedCard) => string {
  const { t } = useStore();
  return (card) =>
    t("account.card", { brand: card.brand, last4: card.last4, expiry: expiryOf(card) });
}

/** Orders, addresses, cards and subscriptions of the signed-in customer. */
export function AccountPage() {
  const { t, href, config } = useStore();
  const router = useRouter();
  const toText = useErrorText();
  const [account, setAccount] = useState<Account | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const answer = await storeApi<{ account: Account | null }>("account");
      if (answer.account) setAccount(answer.account);
      else router.replace(href("/account/sign-in"));
    } catch (cause) {
      setError(toText(cause));
    }
  }, [href, router, toText]);
  useEffect(() => void load(), [load]);

  if (error) return <ErrorMessage>{error}</ErrorMessage>;
  if (!account) return <Status>{t("common.loading")}</Status>;
  const { orders, addresses, cards, subscriptions } = account;
  return (
    <div className="mk-account">
      <p>
        {account.email} <SignOutButton />
      </p>
      <section>
        <h2>{t("account.orders")}</h2>
        {orders.length === 0 && <p>{t("account.noOrders")}</p>}
        <ul className="mk-orders">
          {orders.map((order) => (
            <OrderRow key={order.id} order={order} hasCard={cards.length > 0} />
          ))}
        </ul>
        <Link href={href("/withdrawal")}>{t("withdrawal.link")}</Link>
      </section>
      {config.subscriptions && (
        <section>
          <h2>{t("account.subscriptions")}</h2>
          {subscriptions.length === 0 && <p>{t("account.noSubscriptions")}</p>}
          {subscriptions.map((subscription) => (
            <SubscriptionCard
              key={subscription.id}
              subscription={subscription}
              account={account}
              onChange={load}
            />
          ))}
        </section>
      )}
      <section>
        <h2>{t("account.addresses")}</h2>
        <Addresses addresses={addresses} onChange={load} />
      </section>
      {config.stripe && (
        <section>
          <h2>{t("account.cards")}</h2>
          <Cards cards={cards} onChange={load} />
        </section>
      )}
    </div>
  );
}

/** A past order, which can be ordered again. */
function OrderRow({ order, hasCard }: { order: AccountOrder; hasCard: boolean }) {
  const { t, money, date, locale, config } = useStore();
  const { setCart, setOpen } = useCart();
  const reorder = useTask(async () => {
    const answer = await storeApi<{ cart: Cart }>("account/reorder", {
      method: "POST",
      query: { locale },
      body: { order_id: order.id },
    });
    setCart(answer.cart);
    setOpen(true);
  });
  const items = order.items.flatMap(({ variant_id, quantity }) =>
    variant_id ? [{ variant_id, quantity }] : [],
  );
  return (
    <li>
      <h3>{t("account.order", { number: order.number, date: date(order.created_at, true) })}</h3>
      <p>{order.items.map((item) => `${item.quantity} × ${item.title}`).join(", ")}</p>
      <p>{money(order.total, order.currency)}</p>
      {order.is_cancelled && <p>{t("status.CANCELLED")}</p>}
      <button
        type="button"
        className="mk-button-secondary"
        disabled={reorder.isRunning}
        onClick={() => void reorder.run()}
      >
        {t("account.reorder")}
      </button>
      {config.flags.oneClickBuy && hasCard && items.length > 0 && <OneClickBuy items={items} />}
      <ErrorMessage>{reorder.error}</ErrorMessage>
    </li>
  );
}

/** Saved addresses; one of them receives one-click purchases. */
function Addresses(props: { addresses: SavedAddress[]; onChange: () => Promise<void> }) {
  const { addresses, onChange } = props;
  const { t, config, locale } = useStore();
  const task = useTask(async (path: string, method: "POST" | "DELETE", body?: object) => {
    await storeApi(`account/addresses/${path}`, { method, body });
    await onChange();
  });
  const countries = [...new Set(config.regions.flatMap((region) => region.countries))];
  return (
    <>
      <ul className="mk-addresses">
        {addresses.map((address) => (
          <li key={address.id}>
            <address>
              {address.first_name} {address.last_name}, {address.address_1}, {address.postal_code}{" "}
              {address.city}, {countryName(address.country_code, locale)}
            </address>
            {address.is_default_shipping ? (
              <p>{t("account.default")}</p>
            ) : (
              <button
                type="button"
                className="mk-link"
                disabled={task.isRunning}
                onClick={() => void task.run(address.id, "POST", { is_default_shipping: true })}
              >
                {t("account.makeDefault")}
              </button>
            )}
            <button
              type="button"
              className="mk-link"
              disabled={task.isRunning}
              onClick={() => void task.run(address.id, "DELETE")}
            >
              {t("common.remove")}
            </button>
          </li>
        ))}
      </ul>
      <ErrorMessage>{task.error}</ErrorMessage>
      <details>
        <summary>{t("account.addAddress")}</summary>
        <Form
          submit={t("common.save")}
          onSubmit={async (address) => {
            await storeApi("account/addresses", {
              method: "POST",
              body: { ...address, is_default_shipping: addresses.length === 0 },
            });
            await onChange();
          }}
        >
          <AddressFields countries={countries} />
        </Form>
      </details>
    </>
  );
}

/** Cards kept at Stripe, which the customer can remove. */
function Cards({ cards, onChange }: { cards: SavedCard[]; onChange: () => Promise<void> }) {
  const { t } = useStore();
  const nameOf = useCardName();
  const removal = useTask(async (id: string) => {
    await storeApi(`cards/${id}`, { method: "DELETE" });
    await onChange();
  });
  if (cards.length === 0) return <p>{t("account.noCards")}</p>;
  return (
    <>
      <ul className="mk-cards">
        {cards.map((card) => (
          <li key={card.id}>
            {nameOf(card)}{" "}
            <button
              type="button"
              className="mk-link"
              disabled={removal.isRunning}
              onClick={() => void removal.run(card.id)}
            >
              {t("common.remove")}
            </button>
          </li>
        ))}
      </ul>
      <ErrorMessage>{removal.error}</ErrorMessage>
    </>
  );
}
