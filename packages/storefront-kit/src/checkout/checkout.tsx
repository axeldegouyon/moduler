"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, Suspense, useEffect, useState } from "react";
import { storeApi, StoreApiError } from "../client/api.js";
import {
  CheckField,
  ErrorMessage,
  Field,
  Form,
  SelectField,
  Status,
  useTask,
} from "../client/form.js";
import { cartEvent, useCart, useOnce, useStore } from "../client/store.js";
import { CartLines, CartTotals, CodeForm, FreeShippingBar } from "../components/cart.js";
import { consent } from "../consent/manager.js";
import type { Cart, PaymentSession, PlacedOrder, ShippingOption } from "../data/types.js";
import { countryName } from "../client/format.js";
import { track, trackPurchase } from "../tracking/track.js";
import { renderersOf } from "./payment.js";

type Step = "details" | "shipping" | "payment";

/**
 * The checkout, on one page and without an account.
 *
 * @param props The names of the accepted payment methods, shown above the fold, and the path
 * of the terms of sale.
 */
export function Checkout(props: { paymentMethods: string[]; termsPath: string }) {
  const { t } = useStore();
  const { cart, isReady } = useCart();
  const [step, setStep] = useState<Step>("details");
  // A cart that is empty after the order must not flash while the next page opens.
  const [isPlaced, setPlaced] = useState(false);
  if (!isReady) return <Status>{t("common.loading")}</Status>;
  if (isPlaced) return <Status>{t("checkout.finishing")}</Status>;
  if (!cart || cart.items.length === 0) return <p>{t("cart.empty")}</p>;
  return (
    <div className="mk-checkout">
      <CheckoutStart cart={cart} />
      <div className="mk-checkout-steps">
        <p className="mk-checkout-methods">
          {t("checkout.accepted", { methods: props.paymentMethods.join(", ") })}
        </p>
        <Section title={t("checkout.contact")}>
          {step === "details" ? (
            <DetailsForm cart={cart} onDone={() => setStep("shipping")} />
          ) : (
            <DetailsSummary cart={cart} onEdit={() => setStep("details")} />
          )}
        </Section>
        {step !== "details" && (
          <Section title={t("checkout.shipping")}>
            <ShippingForm key={cart.address?.country_code} onReady={() => setStep("payment")} />
          </Section>
        )}
        {step === "payment" && (
          <Section title={t("checkout.payment")}>
            <PaymentStep cart={cart} termsPath={props.termsPath} onPlaced={() => setPlaced(true)} />
          </Section>
        )}
      </div>
      <aside className="mk-checkout-summary" aria-label={t("cart.title")}>
        <FreeShippingBar cart={cart} />
        <CartLines cart={cart} />
        <CodeForm cart={cart} />
        <CartTotals cart={cart} />
      </aside>
    </div>
  );
}

/** Records the start of the checkout, once. */
function CheckoutStart({ cart }: { cart: Cart }) {
  useOnce(() => track("checkout.started", cartEvent(cart)));
  return null;
}

/** A titled part of the checkout. */
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mk-checkout-section">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

/** The fields of an address, which browsers can fill in. */
export function AddressFields(props: {
  address?: Partial<Record<string, string | null>> | null;
  countries: string[];
}) {
  const { address, countries } = props;
  const { t, locale } = useStore();
  const value = (name: string) => address?.[name] ?? "";
  const country = locale.split("-")[1]?.toLowerCase();
  return (
    <>
      <div className="mk-row">
        <Field
          name="first_name"
          label={t("field.firstName")}
          autoComplete="given-name"
          defaultValue={value("first_name")}
        />
        <Field
          name="last_name"
          label={t("field.lastName")}
          autoComplete="family-name"
          defaultValue={value("last_name")}
        />
      </div>
      <Field
        name="address_1"
        label={t("field.address")}
        autoComplete="address-line1"
        defaultValue={value("address_1")}
      />
      <Field
        name="address_2"
        label={t("field.address2")}
        autoComplete="address-line2"
        required={false}
        defaultValue={value("address_2")}
      />
      <div className="mk-row">
        <Field
          name="postal_code"
          label={t("field.postalCode")}
          autoComplete="postal-code"
          maxLength={12}
          defaultValue={value("postal_code")}
        />
        <Field
          name="city"
          label={t("field.city")}
          autoComplete="address-level2"
          defaultValue={value("city")}
        />
      </div>
      <SelectField
        name="country_code"
        label={t("field.country")}
        value={value("country_code") || (country ?? countries[0])}
        options={countries.map((code) => ({ value: code, label: countryName(code, locale) }))}
      />
      <Field
        name="phone"
        type="tel"
        label={t("field.phone")}
        autoComplete="tel"
        maxLength={30}
        defaultValue={value("phone")}
      />
    </>
  );
}

/** Who orders and where the parcel goes. */
function DetailsForm({ cart, onDone }: { cart: Cart; onDone: () => void }) {
  const { t, locale, policyVersion } = useStore();
  const { setCart } = useCart();
  return (
    <Form
      submit={t("common.continue")}
      onSubmit={async ({ email, newsletter, ...address }) => {
        const answer = await storeApi<{ cart: Cart }>("checkout/details", {
          method: "POST",
          query: { locale },
          body: { email, address },
        });
        if (newsletter) {
          // An offer by email is never worth losing an order for.
          void storeApi("contacts", {
            method: "POST",
            body: {
              email,
              locale,
              subject_id: consent.get()?.subjectId ?? crypto.randomUUID(),
              opt_in: true,
              source: "checkout",
              policy_version: policyVersion,
            },
          }).catch(() => undefined);
        }
        setCart(answer.cart);
        onDone();
      }}
    >
      <Field
        name="email"
        type="email"
        label={t("field.email")}
        autoComplete="email"
        defaultValue={cart.email ?? ""}
      />
      <CheckField name="newsletter" label={t("checkout.newsletter")} />
      <AddressFields address={cart.address} countries={cart.countries} />
    </Form>
  );
}

/** What was given in the first step. */
function DetailsSummary({ cart, onEdit }: { cart: Cart; onEdit: () => void }) {
  const { t, locale } = useStore();
  const { address } = cart;
  return (
    <div className="mk-checkout-done">
      <p>
        {cart.email}
        <br />
        {address?.first_name} {address?.last_name}, {address?.address_1}, {address?.postal_code}{" "}
        {address?.city}, {countryName(address?.country_code ?? "", locale)}
      </p>
      <button type="button" className="mk-link" onClick={onEdit}>
        {t("checkout.edit")}
      </button>
    </div>
  );
}

/** The ways to ship; the cheapest one is chosen first, because it costs the least. */
function ShippingForm({ onReady }: { onReady: () => void }) {
  const { t, money, date, locale } = useStore();
  const { cart, setCart } = useCart();
  const [options, setOptions] = useState<ShippingOption[] | null>(null);
  const choice = useTask(async (optionId: string) => {
    const answer = await storeApi<{ cart: Cart }>("checkout/shipping", {
      method: "POST",
      query: { locale },
      body: { option_id: optionId },
    });
    setCart(answer.cart);
    onReady();
  });
  const list = useTask(async () => {
    const answer = await storeApi<{ options: ShippingOption[] }>("checkout/shipping");
    const sorted = [...answer.options].sort((a, b) => a.price - b.price);
    setOptions(sorted);
    const current = sorted.find((option) => option.id === cart?.shipping_option_id) ?? sorted[0];
    // Chosen again even when unchanged: its price follows the address and the items.
    if (current) await choice.run(current.id);
  });
  useOnce(() => void list.run());
  if (!options) {
    return list.error ? (
      <ErrorMessage>{list.error}</ErrorMessage>
    ) : (
      <Status>{t("common.loading")}</Status>
    );
  }
  if (options.length === 0) return <ErrorMessage>{t("checkout.noShipping")}</ErrorMessage>;
  return (
    <fieldset className="mk-shipping" disabled={choice.isRunning}>
      <legend className="mk-visually-hidden">{t("checkout.shipping")}</legend>
      {options.map((option) => (
        <label key={option.id}>
          <input
            type="radio"
            name="shipping"
            checked={cart?.shipping_option_id === option.id}
            onChange={() => void choice.run(option.id)}
          />
          <span>
            {option.name}
            <small>
              {t("delivery.estimate", { from: date(option.from), to: date(option.to) })}
            </small>
          </span>
          <strong>
            {option.price > 0 ? money(option.price, option.currency_code) : t("delivery.free")}
          </strong>
        </label>
      ))}
      <ErrorMessage>{choice.error}</ErrorMessage>
    </fieldset>
  );
}

/** Every way to pay, and the agreements the order needs. */
function PaymentStep(props: { cart: Cart; termsPath: string; onPlaced: () => void }) {
  const { cart, termsPath, onPlaced } = props;
  const { region, paymentRenderers, config, locale, t, href } = useStore();
  const { isSignedIn } = useCart();
  const place = usePlaceOrder();
  const [hasAgreed, setAgreed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isSubscription = cart.items.some((item) => item.interval_days);
  const agreement = useAgreementText(cart);
  const renderers = renderersOf(region.paymentProviders, paymentRenderers, isSubscription);

  const start = (provider: string) => async (options?: { saveCard?: boolean }) => {
    setError(null);
    if (isSubscription && !hasAgreed) {
      setError(t("checkout.agreementNeeded"));
      return null;
    }
    if (isSubscription) {
      await storeApi("checkout/agreement", {
        method: "POST",
        body: { mandate_text: agreement.join("\n") },
      });
    }
    const { session } = await storeApi<{ session: PaymentSession }>("checkout/payment", {
      method: "POST",
      query: { locale },
      body: { provider, save_card: options?.saveCard },
    });
    return session;
  };
  return (
    <div className="mk-payments">
      {isSubscription && (
        <CheckField
          name="agreement"
          label={agreement.map((line) => (
            <span key={line}>{line} </span>
          ))}
          checked={hasAgreed}
          onChange={setAgreed}
        />
      )}
      <p className="mk-legal">
        {t("checkout.terms")} <Link href={href(termsPath)}>{t("checkout.termsLink")}</Link>.{" "}
        {t("checkout.withdrawal", { days: config.returnDays })}
      </p>
      <ErrorMessage>{error}</ErrorMessage>
      <Suspense fallback={<Status>{t("common.loading")}</Status>}>
        {renderers.map(({ provider, Renderer }) => (
          <Renderer
            key={provider}
            settings={config.paymentSettings[provider] as never}
            amount={cart.total}
            currency={cart.currency}
            locale={locale}
            offersPayLater={cart.total >= (config.payLaterMinimum ?? 0)}
            mustSaveCard={isSubscription}
            canSaveCard={isSignedIn}
            start={start(provider)}
            finish={async () => {
              if (await place()) onPlaced();
              else setError(t("checkout.failed"));
            }}
            fail={(reason = t("checkout.failed")) => setError(reason)}
            returnUrl={`${window.location.origin}${href("/checkout/return")}`}
          />
        ))}
      </Suspense>
    </div>
  );
}

/** @param cart A cart. @returns One sentence per subscription, which the customer agrees to. */
function useAgreementText(cart: Cart): string[] {
  const { t, money, date, config } = useStore();
  return cart.items.flatMap((item) => {
    if (!item.interval_days) return [];
    const next = new Date(Date.now() + item.interval_days * 86_400_000).toISOString();
    return t("checkout.agreement", {
      store: config.storeName,
      amount: money(item.unit_price * item.quantity + cart.shipping_total, cart.currency),
      days: item.interval_days,
      date: date(next.slice(0, 10), true),
    });
  });
}

/** @returns A function that places the order and opens the thank-you page; false when unpaid. */
function usePlaceOrder(): () => Promise<boolean> {
  const router = useRouter();
  const { href } = useStore();
  const { setCart } = useCart();
  return async () => {
    const { order, first } = await completeOrder();
    if (!order) return false;
    if (first) trackPurchase(order);
    router.replace(href("/order-confirmed"));
    setCart(null);
    return true;
  };
}

/**
 * Ask the server to turn the paid cart into an order. The payment provider's own message to
 * the store may be doing it at the same moment, so a conflict is tried again.
 *
 * @returns The order, and whether this is the first time it is shown.
 */
async function completeOrder(): Promise<{ order: PlacedOrder | null; first: boolean }> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await storeApi("checkout/complete", { method: "POST" });
    } catch (error) {
      const isBusy = error instanceof StoreApiError && [0, 409, 503].includes(error.status);
      if (!isBusy || attempt === 5) throw error;
      await new Promise((resolve) => setTimeout(resolve, attempt * 500));
    }
  }
}

/** The page a bank sends the visitor back to. */
export function CheckoutReturn() {
  const { t, href } = useStore();
  const place = usePlaceOrder();
  const [hasFailed, setFailed] = useState(false);
  const task = useTask(async () => setFailed(!(await place())));
  useOnce(() => void task.run());
  if (!hasFailed && !task.error) return <Status>{t("checkout.finishing")}</Status>;
  return (
    <div>
      <ErrorMessage>{t("checkout.failed")}</ErrorMessage>
      <Link href={href("/checkout")} className="mk-button">
        {t("checkout.title")}
      </Link>
    </div>
  );
}

/**
 * Thanks the customer and links to the order's status page.
 *
 * @param props What to show below for the products bought, for example how to use them.
 */
export function OrderConfirmation(props: { children?: (order: PlacedOrder) => ReactNode }) {
  const { t } = useStore();
  const { isSignedIn } = useCart();
  const [order, setOrder] = useState<PlacedOrder | null | undefined>();
  useEffect(() => {
    storeApi<{ order: PlacedOrder | null }>("checkout/order")
      .then((answer) => setOrder(answer.order))
      .catch(() => setOrder(null));
  }, []);
  if (order === undefined) return <Status>{t("common.loading")}</Status>;
  if (!order) return <p>{t("confirmation.none")}</p>;
  return (
    <div className="mk-confirmation">
      <h1>{t("confirmation.title")}</h1>
      <p>{t("confirmation.number", { number: order.order_number })}</p>
      <p>{t("confirmation.email")}</p>
      <a href={order.status_url} className="mk-button">
        {t("confirmation.status")}
      </a>
      {!isSignedIn && <p>{t("confirmation.account")}</p>}
      {props.children?.(order)}
    </div>
  );
}
