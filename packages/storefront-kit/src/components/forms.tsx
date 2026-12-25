"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { storeApi } from "../client/api.js";
import {
  CheckField,
  ErrorMessage,
  Field,
  Form,
  Status,
  TextField,
  useTask,
} from "../client/form.js";
import { useLinkToken } from "../client/link-token.js";
import { useStore } from "../client/store.js";
import { consent, writeCookie } from "../consent/manager.js";
import { LOCALE_COOKIE, parseCookies } from "../data/cookies.js";
import { countryName } from "../client/format.js";

const CAPTURE_COOKIE = "moduler_capture";

/**
 * Asks for an email in exchange for something useful, at most once per period of the store. It never
 * shows on the checkout.
 *
 * @param props The benefit, in the store's words, and where the form is, for the reports.
 */
export function EmailCapture(props: { benefit: ReactNode; source: string }) {
  const { benefit, source } = props;
  const { t, locale, policyVersion, config } = useStore();
  const { emailFormRepeatDays } = config;
  const pathname = usePathname();
  const [isShown, setShown] = useState(false);
  const [isSent, setSent] = useState(false);
  useEffect(() => {
    if (parseCookies(document.cookie).has(CAPTURE_COOKIE)) return;
    setShown(true);
    // Remembering that the form was shown is what the visitor expects of it.
    writeCookie(CAPTURE_COOKIE, "1", emailFormRepeatDays);
  }, [emailFormRepeatDays]);
  if (!isShown || pathname.includes("/checkout")) return null;
  if (isSent) return <Status>{t("capture.done")}</Status>;
  return (
    <section className="mk-capture">
      <div>{benefit}</div>
      <Form
        isPublic
        submit={t("capture.submit")}
        onSubmit={async ({ agree: _agree, ...values }) => {
          await storeApi("contacts", {
            method: "POST",
            body: {
              ...values,
              locale,
              subject_id: consent.get()?.subjectId ?? crypto.randomUUID(),
              opt_in: true,
              source,
              policy_version: policyVersion,
            },
          });
          setSent(true);
        }}
      >
        <Field name="email" type="email" label={t("capture.email")} autoComplete="email" />
        <CheckField name="agree" label={t("capture.agree")} required />
      </Form>
    </section>
  );
}

/** Sends a message to the store's support address. */
export function ContactForm() {
  const { t, locale } = useStore();
  const [requestId] = useState(() => crypto.randomUUID());
  const [isSent, setSent] = useState(false);
  if (isSent) return <Status>{t("contact.sent")}</Status>;
  return (
    <Form
      isPublic
      submit={t("contact.send")}
      onSubmit={async (values) => {
        await storeApi("contact-messages", {
          method: "POST",
          body: { ...values, locale, request_id: requestId },
        });
        setSent(true);
      }}
    >
      <Field name="name" label={t("field.name")} autoComplete="name" />
      <Field name="email" type="email" label={t("field.email")} autoComplete="email" />
      <TextField name="message" label={t("field.message")} />
    </Form>
  );
}

/** Asks for a copy or the deletion of personal data, then confirms it from the email. */
export function PrivacyRequestPage() {
  const { t, locale } = useStore();
  const token = useLinkToken();
  const [isSent, setSent] = useState(false);
  const [result, setResult] = useState<{ kind: "EXPORT" | "ERASE"; data?: unknown } | null>(null);
  const confirmation = useTask(
    async () =>
      setResult(await storeApi("privacy-requests/confirm", { method: "POST", body: { token } })),
    (error) => (error.status === 404 ? t("privacy.invalid") : undefined),
  );
  if (result?.kind === "ERASE") return <Status>{t("privacy.erased")}</Status>;
  if (result) {
    const file = new Blob([JSON.stringify(result.data, null, 2)], { type: "application/json" });
    return (
      <a href={URL.createObjectURL(file)} download="my-data.json" className="mk-button">
        {t("privacy.download")}
      </a>
    );
  }
  if (token && !confirmation.error) {
    return (
      <button
        type="button"
        className="mk-button"
        disabled={confirmation.isRunning}
        onClick={() => void confirmation.run()}
      >
        {t("privacy.confirm")}
      </button>
    );
  }
  if (isSent) return <Status>{t("privacy.sent")}</Status>;
  return (
    <>
      <ErrorMessage>{confirmation.error}</ErrorMessage>
      <Form
        isPublic
        submit={t("privacy.request")}
        onSubmit={async (values) => {
          await storeApi("privacy-requests", { method: "POST", body: { ...values, locale } });
          setSent(true);
        }}
      >
        <Field name="email" type="email" label={t("field.email")} autoComplete="email" />
        <fieldset>
          <legend className="mk-visually-hidden">{t("privacy.title")}</legend>
          {(["EXPORT", "ERASE"] as const).map((kind) => (
            <label key={kind}>
              <input type="radio" name="kind" value={kind} required />
              {t(kind === "EXPORT" ? "privacy.export" : "privacy.erase")}
            </label>
          ))}
        </fieldset>
      </Form>
    </>
  );
}

/**
 * Links to the same page in the store's other languages and countries. The one the visitor
 * chooses is kept, because they ask for it: this needs no consent.
 */
export function LocaleSwitcher() {
  const { config, locale, t } = useStore();
  const pathname = usePathname();
  if (config.locales.length < 2) return null;
  const rest = pathname.split("/").slice(2).join("/");
  return (
    <nav className="mk-locales" aria-label={t("common.language")}>
      <ul>
        {config.locales.map((other) => {
          const [language, country] = other.split("-");
          const name = new Intl.DisplayNames([other], { type: "language" }).of(language!);
          return (
            <li key={other}>
              <Link
                href={`/${other}/${rest}`}
                hrefLang={other}
                lang={other}
                prefetch={false}
                aria-current={other === locale ? "true" : undefined}
                onClick={() => writeCookie(LOCALE_COOKIE, other, 365)}
              >
                {name}
                {country && ` (${countryName(country, other)})`}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
