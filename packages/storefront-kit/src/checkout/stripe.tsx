"use client";

import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { type FormEvent, useMemo, useState } from "react";
import { CheckField, ErrorMessage, useTask } from "../client/form.js";
import { useStore } from "../client/store.js";
import type { PaymentRendererProps } from "./payment.js";
import { stripeClient } from "./stripe-client.js";

/** Methods that let the customer pay later, as Stripe names them. */
const PAY_LATER = ["affirm", "afterpay_clearpay", "alma", "billie", "klarna", "scalapay", "zip"];
/** Currencies that Stripe counts without decimals, or with three. */
const DECIMALS: Readonly<Record<number, readonly string[]>> = {
  0: "bif clp djf gnf jpy kmf krw mga pyg rwf vnd vuv xaf xof xpf".split(" "),
  3: "bhd iqd jod kwd omr tnd".split(" "),
};
/** Currencies that Stripe counts with two decimals, and accepts only in whole units. */
const WHOLE_UNITS = ["isk", "ugx"];

/**
 * Write an amount in Stripe's smallest unit. It must be the amount the backend computes, or
 * Stripe refuses the payment.
 *
 * @param amount The amount.
 * @param currency Its currency, in lower case.
 * @returns The amount in the smallest unit.
 */
export function toMinorUnits(amount: number, currency: string): number {
  if (WHOLE_UNITS.includes(currency)) return Math.round(amount) * 100;
  if (DECIMALS[0]!.includes(currency)) return Math.round(amount);
  // The third decimal must be zero.
  if (DECIMALS[3]!.includes(currency)) return Math.ceil(Math.round(amount * 1000) / 10) * 10;
  return Math.round(amount * 100);
}

/** Cards, Apple Pay, Google Pay, Link and what the store enabled at Stripe. */
export default function StripePayment(props: PaymentRendererProps) {
  const { config, locale } = useStore();
  const [saveCard, setSaveCard] = useState(false);
  const { publishableKey, configuration } = config.stripe!;
  const offersPayLater = props.amount >= (config.payLaterMinimum ?? 0);
  const isSaved = props.mustSaveCard || saveCard;
  const stripe = useMemo(() => stripeClient(publishableKey), [publishableKey]);
  return (
    <Elements
      stripe={stripe}
      options={{
        mode: "payment",
        amount: toMinorUnits(props.amount, props.currency),
        currency: props.currency,
        locale: locale.slice(0, 2) as "auto",
        setupFutureUsage: isSaved ? "off_session" : null,
        ...(configuration && { paymentMethodConfiguration: configuration }),
        ...(!offersPayLater && { excludedPaymentMethodTypes: PAY_LATER }),
      }}
    >
      <PaymentForm {...props} isSaved={isSaved} saveCard={saveCard} setSaveCard={setSaveCard} />
    </Elements>
  );
}

/** Stripe's fields and the button that states the obligation to pay. */
function PaymentForm(
  props: PaymentRendererProps & {
    isSaved: boolean;
    saveCard: boolean;
    setSaveCard: (isSaved: boolean) => void;
  },
) {
  const { amount, currency, start, finish, returnUrl, isSaved } = props;
  const { t, money } = useStore();
  const stripe = useStripe();
  const elements = useElements();
  const [refusal, setRefusal] = useState<string | null>(null);
  const task = useTask(async () => {
    setRefusal(null);
    const checked = await elements!.submit();
    if (checked.error) return;
    const session = await start({ saveCard: isSaved });
    if (!session) return;
    const { error } = await stripe!.confirmPayment({
      elements: elements!,
      clientSecret: session.data.client_secret as string,
      confirmParams: { return_url: returnUrl },
      redirect: "if_required",
    });
    // Stripe words its refusals in the visitor's language.
    if (error) setRefusal(error.message ?? t("checkout.failed"));
    else await finish();
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void task.run();
  };
  return (
    <form onSubmit={submit} className="mk-payment" aria-busy={task.isRunning}>
      <PaymentElement options={{ layout: "accordion" }} />
      {props.mustSaveCard ? (
        <p>{t("checkout.saveNeeded")}</p>
      ) : (
        props.canSaveCard && (
          <CheckField
            name="save-card"
            label={t("checkout.saveCard")}
            checked={props.saveCard}
            onChange={props.setSaveCard}
          />
        )
      )}
      <ErrorMessage>{refusal ?? task.error}</ErrorMessage>
      <button type="submit" className="mk-button" disabled={!stripe || !elements || task.isRunning}>
        {t("checkout.pay", { amount: money(amount, currency) })}
      </button>
    </form>
  );
}
