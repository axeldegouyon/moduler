"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { storeApi } from "../client/api.js";
import { ErrorMessage, Field, Form, SelectField, Status, useTask } from "../client/form.js";
import { useLinkToken } from "../client/link-token.js";
import { useStore } from "../client/store.js";
import type { Account, CardPayment, Subscription } from "../data/types.js";
import { useCardName } from "../account/account.js";
import { payWithSavedCard } from "../account/one-click.js";

type Action = "skip" | "pause" | "resume" | "cancel";

/** What is delivered, when and for how much. */
function Summary({ subscription }: { subscription: Subscription }) {
  const { t, money, date } = useStore();
  return (
    <>
      <h3>
        {subscription.quantity} × {subscription.title}
      </h3>
      <p>
        {t(`subscription.${subscription.status}`)},{" "}
        {t("cart.subscription", { days: subscription.interval_days })}
      </p>
      {subscription.next_renewal_on && (
        <p>
          {t("subscription.next", {
            date: date(subscription.next_renewal_on, true),
            amount: money(subscription.amount, subscription.currency_code),
          })}
        </p>
      )}
      {subscription.is_last_delivery && (
        <p>
          {t("subscription.last")}
          {subscription.intervals_days.length > 0 && ` ${t("subscription.keep")}`}
        </p>
      )}
    </>
  );
}

/** A button that cancels after a second click. */
function CancelButton(props: { isDisabled: boolean; onConfirm: () => void }) {
  const { t } = useStore();
  const [isAsking, setAsking] = useState(false);
  return isAsking ? (
    <button
      type="button"
      className="mk-button"
      disabled={props.isDisabled}
      onClick={props.onConfirm}
    >
      {t("subscription.cancelConfirm")}
    </button>
  ) : (
    <button type="button" className="mk-link" onClick={() => setAsking(true)}>
      {t("subscription.cancel")}
    </button>
  );
}

/** A subscription in the account, where everything can be changed online. */
export function SubscriptionCard(props: {
  subscription: Subscription;
  account: Account;
  onChange: () => Promise<void>;
}) {
  const { subscription, account, onChange } = props;
  const { t } = useStore();
  const nameOf = useCardName();
  // The current interval stays in the list, even when the store no longer offers it.
  const intervals = [...new Set([...subscription.intervals_days, subscription.interval_days])].sort(
    (a, b) => a - b,
  );
  const url = `subscriptions/${subscription.id}`;
  const task = useTask(async (action: Action) => {
    await storeApi(`${url}/${action}`, { method: "POST" });
    await onChange();
  });
  if (subscription.status === "CANCELLED") {
    return (
      <article className="mk-subscription">
        <Summary subscription={subscription} />
      </article>
    );
  }
  const button = (action: Action) => (
    <button
      type="button"
      className="mk-button-secondary"
      disabled={task.isRunning}
      onClick={() => void task.run(action)}
    >
      {t(`subscription.${action}`)}
    </button>
  );
  return (
    <article className="mk-subscription">
      <Summary subscription={subscription} />
      <details>
        <summary>{t("subscription.manage")}</summary>
        <Form
          submit={t("common.save")}
          onSubmit={async (values) => {
            await storeApi(url, {
              method: "POST",
              body: {
                interval_days: Number(values.interval_days),
                quantity: Number(values.quantity),
                address_id: values.address_id,
                card_id: values.card_id,
              },
            });
            await onChange();
          }}
        >
          <SelectField
            name="interval_days"
            label={t("subscription.every")}
            value={String(subscription.interval_days)}
            options={intervals.map((days) => ({
              value: String(days),
              label: t("subscription.days", { days }),
            }))}
          />
          <Field
            name="quantity"
            type="number"
            min={1}
            max={100}
            label={t("field.quantity")}
            defaultValue={subscription.quantity}
          />
          <SelectField
            name="address_id"
            label={t("subscription.address")}
            value={subscription.shipping_address_id}
            options={account.addresses.map((address) => ({
              value: address.id,
              label: `${address.address_1}, ${address.city}`,
            }))}
          />
          <SelectField
            name="card_id"
            label={t("subscription.card")}
            value={subscription.card_id}
            options={account.cards.map((card) => ({ value: card.id, label: nameOf(card) }))}
          />
        </Form>
      </details>
      <div className="mk-actions">
        {subscription.status === "ACTIVE" ? (
          <>
            {button("skip")}
            {button("pause")}
          </>
        ) : (
          button("resume")
        )}
        <CancelButton isDisabled={task.isRunning} onConfirm={() => void task.run("cancel")} />
      </div>
      <ErrorMessage>{task.error}</ErrorMessage>
    </article>
  );
}

/** The page of a renewal email: skip, pay or cancel without signing in. */
export function SubscriptionLinkPage() {
  const { t, href, config } = useStore();
  const token = useLinkToken();
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const act = useTask(
    async (action: "view" | "skip" | "cancel") => {
      const answer = await storeApi<{ subscription: Subscription }>("subscriptions/link", {
        method: "POST",
        body: { token, action },
      });
      setSubscription(answer.subscription);
      if (action !== "view") setMessage(t("subscription.saved"));
    },
    (error) => (error.status === 404 ? t("subscription.invalid") : undefined),
  );
  const payment = useTask(
    async () => {
      const order = await payWithSavedCard(config.stripe!.publishableKey, () =>
        storeApi<CardPayment>("subscriptions/link", {
          method: "POST",
          body: { token, action: "pay" },
        }),
      );
      if (order) setMessage(t("subscription.paid"));
      else payment.setError(t("oneClick.failed"));
    },
    (error) => (error.status === 400 ? t("oneClick.failed") : undefined),
  );
  const { run } = act;
  useEffect(() => {
    if (token) void run("view");
    // Only a new token opens another subscription.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  if (subscription) {
    const isActive = subscription.status === "ACTIVE";
    return (
      <article className="mk-subscription">
        <Summary subscription={subscription} />
        {message && <Status>{message}</Status>}
        <div className="mk-actions">
          {isActive && (
            <>
              <button
                type="button"
                className="mk-button-secondary"
                disabled={payment.isRunning}
                onClick={() => void payment.run()}
              >
                {t("subscription.pay")}
              </button>
              <button
                type="button"
                className="mk-button-secondary"
                disabled={act.isRunning}
                onClick={() => void act.run("skip")}
              >
                {t("subscription.skip")}
              </button>
            </>
          )}
          {subscription.status !== "CANCELLED" && (
            <CancelButton isDisabled={act.isRunning} onConfirm={() => void act.run("cancel")} />
          )}
        </div>
        <ErrorMessage>{act.error ?? payment.error}</ErrorMessage>
        <Link href={href("/account")}>{t("subscription.manage")}</Link>
      </article>
    );
  }
  if (token === undefined || (token && !act.error)) return <Status>{t("common.loading")}</Status>;
  return (
    <p role="alert">
      {act.error ?? t("subscription.invalid")}{" "}
      <Link href={href("/account/sign-in")}>{t("signIn.title")}</Link>
    </p>
  );
}
