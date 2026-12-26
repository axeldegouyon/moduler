"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { storeApi, StoreApiError } from "../client/api.js";
import { Field, Form, Status, useErrorText } from "../client/form.js";
import { useLinkToken } from "../client/link-token.js";
import { useStore } from "../client/store.js";
import type { OrderDocument, OrderStatus } from "../data/types.js";

/** The fields that identify an order without an account. */
export function OrderLookup(props: {
  submit: string;
  onSubmit: (values: { order_number: string; email: string }) => Promise<unknown>;
}) {
  const { t } = useStore();
  return (
    <Form
      submit={props.submit}
      wordError={(error) => (error.status === 404 ? t("status.notFound") : undefined)}
      onSubmit={({ order_number, email }) =>
        props.onSubmit({ order_number: order_number!.replace(/\D/g, ""), email: email! })
      }
    >
      <Field name="order_number" label={t("field.orderNumber")} inputMode="numeric" />
      <Field name="email" type="email" label={t("field.email")} autoComplete="email" />
    </Form>
  );
}

/** Where an order is, from the link of an email or from its number and email. */
export function OrderStatusPage() {
  const { t } = useStore();
  const token = useLinkToken();
  const toText = useErrorText();
  const [order, setOrder] = useState<OrderStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const find = async (body: object) => {
    const answer = await storeApi<{ order: OrderStatus }>("order-status", { method: "POST", body });
    setOrder(answer.order);
  };
  useEffect(() => {
    if (!token) return;
    find({ token }).catch((cause: unknown) =>
      setError(
        cause instanceof StoreApiError && cause.status === 404
          ? t("status.notFound")
          : toText(cause),
      ),
    );
  }, [token, t, toText]);
  if (order) return <OrderTimeline order={order} token={token} />;
  if (token === undefined || (token && !error)) return <Status>{t("common.loading")}</Status>;
  return (
    <div className="mk-status-lookup">
      {error && <p role="alert">{error}</p>}
      <OrderLookup submit={t("status.lookup")} onSubmit={find} />
    </div>
  );
}

/** Buttons that download the invoice of an order and its credit notes. */
function Documents(props: { documents: OrderDocument[]; token: string }) {
  const { t, date } = useStore();
  const toText = useErrorText();
  const [error, setError] = useState<string | null>(null);
  const download = async (number: string) => {
    setError(null);
    try {
      const { document: file } = await storeApi<{
        document: { filename: string; contentType: string; content: string };
      }>("order-status/documents", { method: "POST", body: { token: props.token, number } });
      const bytes = Uint8Array.from(atob(file.content), (char) => char.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: file.contentType }));
      const link = document.createElement("a");
      link.href = url;
      link.download = file.filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (cause) {
      setError(toText(cause));
    }
  };
  return (
    <>
      <h2>{t("status.documents")}</h2>
      <ul>
        {props.documents.map(({ number, type, issued_on }) => (
          <li key={number}>
            <button type="button" className="mk-link" onClick={() => download(number)}>
              {t(`status.${type}`, { number, date: date(issued_on) })}
            </button>
          </li>
        ))}
      </ul>
      {error && <p role="alert">{error}</p>}
    </>
  );
}

/** The steps of an order, with the date each one was reached. */
export function OrderTimeline({ order, token }: { order: OrderStatus; token?: string | null }) {
  const { t, date, href } = useStore();
  const { estimated_from: from, estimated_to: to, planned_delivery_at: planned } = order;
  const isOver = order.stage === "DELIVERED" || order.stage === "CANCELLED";
  return (
    <div className="mk-order-status">
      <p>
        {t("status.greeting", {
          name: order.first_name,
          number: order.order_number,
          city: order.city,
        })}
      </p>
      {order.stage === "CANCELLED" ? (
        <p>
          <strong>{t("status.CANCELLED")}</strong>
        </p>
      ) : (
        <ol className="mk-timeline">
          {order.steps.map((step) => (
            <li
              key={step.stage}
              data-reached={step.reached_at !== null}
              aria-current={step.stage === order.stage ? "step" : undefined}
            >
              <span>{t(`status.${step.stage}`)}</span>
              <span>{step.reached_at ? date(step.reached_at) : t("status.pending")}</span>
            </li>
          ))}
        </ol>
      )}
      {!isOver && (planned || (from && to)) && (
        <p>
          {planned
            ? t("status.planned", { date: date(planned) })
            : t("delivery.estimate", { from: date(from!), to: date(to!) })}
        </p>
      )}
      {order.trackings.map((tracking) => {
        const text = t("status.track", { carrier: tracking.carrier, number: tracking.number });
        return (
          <p key={tracking.number}>
            {tracking.url ? (
              <a href={tracking.url} rel="noreferrer" target="_blank">
                {text}
              </a>
            ) : (
              text
            )}
          </p>
        );
      })}
      <h2>{t("status.items")}</h2>
      <ul>
        {order.items.map((item) => (
          <li key={item.id}>
            {item.quantity} × {item.title}
          </li>
        ))}
      </ul>
      {token && order.documents && order.documents.length > 0 && (
        <Documents documents={order.documents} token={token} />
      )}
      {order.withdrawal.open && (
        <Link href={`${href("/withdrawal")}#token=${order.withdrawal.token}`}>
          {t("withdrawal.link")}
        </Link>
      )}
    </div>
  );
}
