"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { storeApi, StoreApiError } from "../client/api.js";
import { ErrorMessage, Field, Form, Status, useErrorText, useTask } from "../client/form.js";
import { useCart, useOnce, useStore } from "../client/store.js";
import { consent, writeCookie } from "../consent/manager.js";
import type { AffiliateAccount } from "../data/types.js";
import type { MessageKey } from "@modulerjs/languages/interface";
import { parseHandle, REFERRAL_COOKIE } from "./referral.js";

/**
 * Remember which affiliate sent the visitor, as soon as marketing is accepted. Nothing is
 * kept for a visitor who refuses: they can still use the affiliate's code.
 *
 * @param handle The affiliate's handle.
 * @param days The store's attribution window.
 * @returns A function that stops waiting for the choice.
 */
function rememberReferral(handle: string, days: number): () => void {
  const save = () => {
    if (consent.get()?.marketing) writeCookie(REFERRAL_COOKIE, handle, days);
  };
  save();
  return consent.subscribe(save);
}

interface Referrer {
  name: string;
  code: string | null;
}

/**
 * Find who sent the visitor, and credit them if the visitor accepts it.
 *
 * @param handle The handle of the address, if any.
 * @returns The affiliate, or null when there is none.
 */
function useReferrer(handle: string | undefined): Referrer | null {
  const { config } = useStore();
  const [affiliate, setAffiliate] = useState<Referrer | null>(null);
  const { attributionDays } = config;
  useEffect(() => {
    const known = parseHandle(handle);
    if (!known || !config.flags.affiliates) return;
    storeApi<{ affiliate: Referrer | null }>(`affiliates/${known}`)
      .then((answer) => setAffiliate(answer.affiliate))
      .catch(() => undefined);
    return rememberReferral(known, attributionDays);
  }, [handle, attributionDays, config.flags.affiliates]);
  return affiliate;
}

/** The code of an affiliate, applied in one tap. */
function ReferrerCode({ code }: { code: string }) {
  const { t } = useStore();
  const { applyCode } = useCart();
  const [isApplied, setApplied] = useState(false);
  const task = useTask(async () => {
    const reason = await applyCode(code);
    if (reason) task.setError(t(`code.${reason}` as MessageKey));
    else setApplied(true);
  });
  if (isApplied) return <Status>{t("affiliate.applied", { code })}</Status>;
  return (
    <>
      <p>
        {t("affiliate.code", { code })}{" "}
        <button
          type="button"
          className="mk-button-secondary"
          disabled={task.isRunning}
          onClick={() => void task.run()}
        >
          {t("affiliate.apply")}
        </button>
      </p>
      <ErrorMessage>{task.error}</ErrorMessage>
    </>
  );
}

/** Welcomes, on any page, a visitor whose address ends with `?ref=` and an affiliate's handle. */
export function ReferralNotice() {
  const { t } = useStore();
  const [handle, setHandle] = useState<string>();
  // Read in the browser, so that the pages stay the same for everyone.
  useOnce(() => setHandle(new URLSearchParams(window.location.search).get("ref") ?? undefined));
  const affiliate = useReferrer(handle);
  if (!affiliate) return null;
  return (
    <aside className="mk-referral">
      <p>{t("affiliate.welcome", { name: affiliate.name })}</p>
      {affiliate.code && <ReferrerCode code={affiliate.code} />}
    </aside>
  );
}

/** The page of an affiliate link: who recommends the store, and their code. */
export function AffiliateLanding({ handle }: { handle: string }) {
  const { t, href, config } = useStore();
  const affiliate = useReferrer(handle);
  return (
    <section className="mk-affiliate">
      <h1>{affiliate ? t("affiliate.welcome", { name: affiliate.name }) : config.storeName}</h1>
      {affiliate?.code && <ReferrerCode code={affiliate.code} />}
      <Link href={href("/")} className="mk-button">
        {t("affiliate.shop")}
      </Link>
    </section>
  );
}

/** Commissions, payments and payout method of the signed-in affiliate. */
export function AffiliatePortal() {
  const { t, href, money, date } = useStore();
  const toText = useErrorText();
  const [account, setAccount] = useState<AffiliateAccount | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = async () => {
    try {
      setAccount(await storeApi<AffiliateAccount>("affiliate"));
    } catch (cause) {
      if (cause instanceof StoreApiError && cause.status === 401) {
        window.location.replace(href("/affiliates/sign-in"));
      } else setError(toText(cause));
    }
  };
  useOnce(() => void load());
  if (error) return <ErrorMessage>{error}</ErrorMessage>;
  if (!account) return <Status>{t("common.loading")}</Status>;
  const state = (status: string) => t(`affiliate.${status}` as MessageKey);
  return (
    <div className="mk-portal">
      <h2>{account.name}</h2>
      <p>{t("affiliate.rate", { rate: Math.round(account.commission_rate * 10_000) / 100 })}</p>
      <dl>
        <dt>{t("affiliate.link")}</dt>
        <dd>{account.link}</dd>
        <dt>{t("affiliate.codes")}</dt>
        <dd>{account.codes.join(", ") || "–"}</dd>
      </dl>
      <section>
        <h3>{t("affiliate.totals")}</h3>
        {account.totals.length === 0 && <p>{t("affiliate.nothing")}</p>}
        <ul>
          {account.totals.map((total) => (
            <li key={`${total.currency_code}-${total.status}`}>
              {state(total.status)}: {money(total.amount, total.currency_code)}
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h3>{t("affiliate.payouts")}</h3>
        {account.payouts.length === 0 && <p>{t("affiliate.nothing")}</p>}
        <ul>
          {account.payouts.map((payout) => (
            <li key={payout.date}>
              {date(payout.paid_at ?? payout.date, true)}:{" "}
              {money(payout.amount, payout.currency_code)}, {state(payout.status)}
            </li>
          ))}
        </ul>
      </section>
      <PayoutMethod method={account.payout_method} onChange={load} />
    </div>
  );
}

/** Choose between PayPal and a bank account through Stripe. */
function PayoutMethod(props: {
  method: AffiliateAccount["payout_method"];
  onChange: () => Promise<void>;
}) {
  const { method, onChange } = props;
  const { t, locale, href } = useStore();
  const [mustSignIn, setMustSignIn] = useState(false);
  const task = useTask(async (body: object) => {
    try {
      const { url } = await storeApi<{ url: string | null }>("affiliate/payout-method", {
        method: "POST",
        body: { ...body, locale },
      });
      if (url) window.location.assign(url);
      else await onChange();
    } catch (error) {
      if (!(error instanceof StoreApiError) || error.status !== 403) throw error;
      setMustSignIn(true);
    }
  });
  if (method.available.length === 0) return null;
  const names = { PAYPAL: "PayPal", STRIPE: "Stripe" };
  return (
    <section>
      <h3>{t("affiliate.method")}</h3>
      <p>
        {method.ready && method.provider
          ? `${t("affiliate.methodReady", { provider: names[method.provider] })} ${method.account ?? ""}`
          : t("affiliate.methodMissing")}
      </p>
      {mustSignIn && (
        <p role="alert">
          {t("affiliate.signInAgain")}{" "}
          <Link href={href("/affiliates/sign-in")}>{t("affiliate.signIn")}</Link>
        </p>
      )}
      {method.available.includes("PAYPAL") && (
        <Form
          submit={t("affiliate.usePaypal")}
          onSubmit={({ email }) => task.run({ provider: "PAYPAL", email })}
        >
          <Field name="email" type="email" label={t("affiliate.paypalEmail")} />
        </Form>
      )}
      {method.available.includes("STRIPE") && (
        <button
          type="button"
          className="mk-button-secondary"
          disabled={task.isRunning}
          onClick={() => void task.run({ provider: "STRIPE" })}
        >
          {t("affiliate.useStripe")}
        </button>
      )}
      <ErrorMessage>{task.error}</ErrorMessage>
    </section>
  );
}
