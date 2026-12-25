"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { storeApi, StoreApiError } from "../client/api.js";
import { ErrorMessage, Field, Form, Status, useErrorText, useTask } from "../client/form.js";
import { useLinkToken } from "../client/link-token.js";
import { useStore } from "../client/store.js";
import type { WithdrawalForm as FormData } from "../data/types.js";
import { formatDateTime } from "../client/format.js";
import { OrderLookup } from "./order-status.js";

interface Statement {
  name: string;
  email: string;
  items: { id: string; quantity: number }[];
}

/**
 * The online withdrawal function that EU law requires, open to guests, in two steps.
 *
 * @param props The path of the contact page.
 */
export function WithdrawalPage({ contactPath }: { contactPath: string }) {
  const { t, href, locale } = useStore();
  const token = useLinkToken();
  const toText = useErrorText();
  const [form, setForm] = useState<FormData | null>(null);
  const [statement, setStatement] = useState<Statement | null>(null);
  const [submittedAt, setSubmittedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const open = async (body: object) => {
    const answer = await storeApi<{ withdrawal: FormData }>("withdrawals/lookup", {
      method: "POST",
      body,
    });
    setForm(answer.withdrawal);
  };
  useEffect(() => {
    if (!token) return;
    open({ token }).catch((cause: unknown) =>
      setError(
        cause instanceof StoreApiError && cause.status === 404
          ? t("status.notFound")
          : toText(cause),
      ),
    );
  }, [token, t, toText]);
  const confirmation = useTask(async () => {
    const answer = await storeApi<{ submitted_at: string }>("withdrawals", {
      method: "POST",
      body: { token: form!.token, ...statement },
    });
    setSubmittedAt(answer.submitted_at);
  });

  if (submittedAt) {
    return <Status>{t("withdrawal.done", { date: formatDateTime(submittedAt, locale) })}</Status>;
  }
  if (statement) {
    // The law wants one button on this step, and nothing else.
    return (
      <div className="mk-withdrawal">
        <button
          type="button"
          className="mk-button"
          disabled={confirmation.isRunning}
          onClick={() => void confirmation.run()}
        >
          {t("withdrawal.confirm")}
        </button>
        <ErrorMessage>{confirmation.error}</ErrorMessage>
      </div>
    );
  }
  if (form && !form.open) {
    return (
      <p>
        {t("withdrawal.closed")} <Link href={href(contactPath)}>{t("withdrawal.contact")}</Link>
      </p>
    );
  }
  if (form) return <StatementForm form={form} onReady={setStatement} />;
  if (token === undefined || (token && !error)) return <Status>{t("common.loading")}</Status>;
  return (
    <div className="mk-withdrawal">
      <p>{t("withdrawal.intro")}</p>
      <ErrorMessage>{error}</ErrorMessage>
      <OrderLookup submit={t("common.continue")} onSubmit={open} />
    </div>
  );
}

/** The first step: who withdraws, from which items, and where the proof is sent. */
function StatementForm(props: { form: FormData; onReady: (statement: Statement) => void }) {
  const { form, onReady } = props;
  const { t } = useStore();
  const [quantities, setQuantities] = useState(
    () => new Map(form.items.map((item) => [item.id, item.quantity])),
  );
  const [isEmpty, setEmpty] = useState(false);
  return (
    <Form
      className="mk-withdrawal"
      submit={t("common.continue")}
      onSubmit={async ({ name, email }) => {
        const items = [...quantities].flatMap(([id, quantity]) =>
          quantity > 0 ? [{ id, quantity }] : [],
        );
        setEmpty(items.length === 0);
        if (items.length > 0) onReady({ name: name!, email: email!, items });
      }}
    >
      <p>{t("withdrawal.order", { number: form.order_number })}</p>
      <Field name="name" label={t("field.name")} autoComplete="name" />
      <Field name="email" type="email" label={t("withdrawal.email")} autoComplete="email" />
      <fieldset>
        <legend>{t("withdrawal.items")}</legend>
        {form.items.map((item) => (
          <label key={item.id} className="mk-withdrawal-item">
            <span>{item.title}</span>
            <select
              value={quantities.get(item.id)}
              onChange={(event) =>
                setQuantities(new Map(quantities).set(item.id, Number(event.target.value)))
              }
            >
              {Array.from({ length: item.quantity + 1 }, (_unused, count) => (
                <option key={count} value={count}>
                  {count}
                </option>
              ))}
            </select>
          </label>
        ))}
      </fieldset>
      <ErrorMessage>{isEmpty && t("common.required")}</ErrorMessage>
    </Form>
  );
}
