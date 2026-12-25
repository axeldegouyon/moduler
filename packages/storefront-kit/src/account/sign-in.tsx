"use client";

import { useState } from "react";
import { storeApi } from "../client/api.js";
import { ErrorMessage, Field, Form, Status, useTask } from "../client/form.js";
import { useLinkToken } from "../client/link-token.js";
import { useStore } from "../client/store.js";

/**
 * Signs a customer or an affiliate in with a link sent by email, without a password. The
 * link needs one more click, because mail programs open links on their own to check them.
 *
 * @param props Who signs in, and the page that follows.
 */
export function SignInPage(props: { actor?: "customer" | "affiliate"; nextPath: string }) {
  const { actor = "customer", nextPath } = props;
  const { t, config, locale, href } = useStore();
  const token = useLinkToken();
  const [isSent, setSent] = useState(false);
  const path = actor === "customer" ? "sign-in" : "affiliate/sign-in";
  const confirmation = useTask(
    async () => {
      await storeApi(`${path}/confirm`, { method: "POST", body: { token } });
      // A full load, so that every part of the page knows who is signed in.
      window.location.assign(href(nextPath));
    },
    (error) => (error.status < 500 ? t("signIn.invalid") : undefined),
  );
  if (token === undefined) return <Status>{t("common.loading")}</Status>;
  if (token && !confirmation.error) {
    return (
      <button
        type="button"
        className="mk-button"
        disabled={confirmation.isRunning}
        onClick={() => void confirmation.run()}
      >
        {t("signIn.confirm")}
      </button>
    );
  }
  if (isSent) return <Status>{t("signIn.sent", { minutes: config.signInMinutes })}</Status>;
  return (
    <div className="mk-sign-in">
      <ErrorMessage>{confirmation.error}</ErrorMessage>
      <p>{t("signIn.intro")}</p>
      <Form
        isPublic
        submit={t("signIn.send")}
        onSubmit={async (values) => {
          await storeApi(path, { method: "POST", body: { ...values, locale } });
          setSent(true);
        }}
      >
        <Field name="email" type="email" label={t("field.email")} autoComplete="email" />
      </Form>
    </div>
  );
}

/** Ends the session on this device. */
export function SignOutButton() {
  const { t, href } = useStore();
  const task = useTask(async () => {
    await storeApi("sign-out", { method: "POST" });
    window.location.assign(href("/"));
  });
  return (
    <button
      type="button"
      className="mk-link"
      disabled={task.isRunning}
      onClick={() => void task.run()}
    >
      {t("signIn.out")}
    </button>
  );
}
