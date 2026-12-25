"use client";

import Link from "next/link";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { storeApi } from "../client/api.js";
import { ErrorMessage, useTask } from "../client/form.js";
import { useCart, useOnce, useStore } from "../client/store.js";
import type { DeliveryMethod, ProductPrice, Product, Variant } from "../data/types.js";
import { track } from "../tracking/track.js";
import { Price } from "./price.js";

interface Selection {
  product: Product;
  variant: Variant | null;
  options: Record<string, string>;
  choose: (option: string, value: string) => void;
  quantity: number;
  setQuantity: (quantity: number) => void;
  /** Days between two deliveries, or null for a single purchase. */
  interval: number | null;
  setInterval: (interval: number | null) => void;
  /** The price of one unit for the chosen quantity and purchase type. */
  unitPrice: ProductPrice | null;
}

const SelectionContext = createContext<Selection | null>(null);

/** @returns What is chosen on the product page. @throws {Error} Outside `ProductProvider`. */
export function useSelection(): Selection {
  const value = useContext(SelectionContext);
  if (!value) throw new Error("Wrap the product page in <ProductProvider>");
  return value;
}

/** Shares the chosen variant and quantity between the parts of a product page. */
export function ProductProvider({ product, children }: { product: Product; children: ReactNode }) {
  const { config } = useStore();
  const first = product.variants.find((variant) => variant.inStock) ?? product.variants[0];
  const [options, setOptions] = useState<Record<string, string>>(first?.options ?? {});
  const [quantity, setQuantity] = useState(1);
  const [interval, setInterval] = useState<number | null>(null);

  useOnce(() =>
    track("product.viewed", {
      product_id: product.id,
      handle: product.handle,
      ...(product.price && { value: product.price.amount, currency: product.price.currency }),
    }),
  );

  const value = useMemo((): Selection => {
    const variant =
      product.variants.find((candidate) =>
        Object.entries(candidate.options).every(([title, choice]) => options[title] === choice),
      ) ?? null;
    return {
      product,
      variant,
      options,
      choose: (option, choice) => setOptions({ ...options, [option]: choice }),
      quantity,
      setQuantity,
      interval,
      setInterval,
      unitPrice: variant && unitPrice(variant, quantity, interval && config.subscriptions),
    };
  }, [product, options, quantity, interval, config.subscriptions]);
  return <SelectionContext.Provider value={value}>{children}</SelectionContext.Provider>;
}

/**
 * Compute the price of one unit, as the backend does.
 *
 * @param variant The variant.
 * @param quantity How many are bought.
 * @param subscription The subscriber's discount, when it is a subscription.
 * @returns The price, or null when the variant has none.
 */
export function unitPrice(
  variant: Variant,
  quantity: number,
  subscription?: { discountPercent: number } | null | 0,
): ProductPrice | null {
  const { price, tiers } = variant;
  if (!price) return null;
  const tier = tiers.findLast(({ from }) => from <= quantity);
  const amount = Math.min(price.amount, tier?.amount ?? price.amount);
  const discount = subscription ? subscription.discountPercent : 0;
  return { ...price, amount: Math.round(amount * (100 - discount)) / 100 };
}

/** The price of what is chosen. */
export function SelectedPrice() {
  return <Price price={useSelection().unitPrice} showVat />;
}

/** One group of choices per option; hidden when there is nothing to choose. */
export function VariantPicker() {
  const { product, options, choose } = useSelection();
  const id = useId();
  if (product.variants.length < 2) return null;
  return (
    <div className="mk-variants">
      {product.options.map(({ title, values }) => (
        <fieldset key={title} className="mk-options">
          <legend>{title}</legend>
          {values.map((value) => (
            <label key={value} className="mk-option">
              <input
                type="radio"
                name={`${id}-${title}`}
                checked={options[title] === value}
                onChange={() => choose(title, value)}
              />
              <span>{value}</span>
            </label>
          ))}
        </fieldset>
      ))}
    </div>
  );
}

/** "Buy more, save more": the price of each quantity, and what it saves. */
export function VolumeTiers() {
  const { variant, quantity, setQuantity } = useSelection();
  const { t, money } = useStore();
  const name = useId();
  if (!variant?.price || variant.tiers.length === 0) return null;
  const { amount, currency } = variant.price;
  const tiers = [{ from: 1, amount }, ...variant.tiers];
  return (
    <fieldset className="mk-tiers">
      <legend>{t("product.tiers")}</legend>
      {tiers.map((tier) => (
        <label key={tier.from} className="mk-tier">
          <input
            type="radio"
            name={name}
            checked={tiers.findLast(({ from }) => from <= quantity) === tier}
            onChange={() => setQuantity(tier.from)}
          />
          <span>
            {t("product.tier", { quantity: tier.from, price: money(tier.amount, currency) })}
          </span>
          {tier.amount < amount && (
            <strong className="mk-price-saving">
              {t("price.save", { percent: Math.round((1 - tier.amount / amount) * 100) })}
            </strong>
          )}
        </label>
      ))}
    </fieldset>
  );
}

/** One purchase or a subscription; the subscription is never chosen in advance. */
export function SubscriptionOption() {
  const { product, variant, quantity, interval, setInterval } = useSelection();
  const { config, t, money, href } = useStore();
  const { isSignedIn } = useCart();
  const name = useId();
  const settings = config.subscriptions;
  const [shortest] = product.subscriptionIntervals;
  if (!settings || !shortest || !variant) return null;
  const { discountPercent } = settings;
  const price = unitPrice(variant, quantity, settings);
  return (
    <fieldset className="mk-purchase">
      <label>
        <input
          type="radio"
          name={name}
          checked={interval === null}
          onChange={() => setInterval(null)}
        />
        <span>{t("product.oneTime")}</span>
      </label>
      <label>
        <input
          type="radio"
          name={name}
          checked={interval !== null}
          onChange={() => setInterval(shortest)}
        />
        <span>
          {discountPercent > 0
            ? t("product.subscribeSave", { percent: discountPercent })
            : t("product.subscribe")}
        </span>
      </label>
      {interval !== null && price && (
        <div className="mk-purchase-details">
          <select
            aria-label={t("subscription.every")}
            value={interval}
            onChange={(event) => setInterval(Number(event.target.value))}
          >
            {product.subscriptionIntervals.map((days) => (
              <option key={days} value={days}>
                {t("product.every", { days })}
              </option>
            ))}
          </select>
          <p>
            {t("product.subscribeInfo", {
              price: money(price.amount * quantity, price.currency),
              days: interval,
            })}
          </p>
          {!isSignedIn && (
            <Link href={href("/account/sign-in")}>{t("product.signInToSubscribe")}</Link>
          )}
        </div>
      )}
    </fieldset>
  );
}

/** Buttons and a field to choose a quantity. */
export function QuantityPicker(props: { value: number; onChange: (value: number) => void }) {
  const { value, onChange } = props;
  const { t } = useStore();
  return (
    <div className="mk-quantity" role="group" aria-label={t("field.quantity")}>
      <button
        type="button"
        aria-label="−"
        disabled={value <= 1}
        onClick={() => onChange(value - 1)}
      >
        −
      </button>
      <output>{value}</output>
      <button
        type="button"
        aria-label="+"
        disabled={value >= 100}
        onClick={() => onChange(value + 1)}
      >
        +
      </button>
    </div>
  );
}

/** Puts what is chosen in the cart. */
export function AddToCart({ label }: { label?: ReactNode }) {
  const { variant, quantity, interval } = useSelection();
  const { t } = useStore();
  const { add, isSignedIn } = useCart();
  const task = useTask(() =>
    add({ variantId: variant!.id, quantity, intervalDays: interval ?? undefined }),
  );
  const canBuy = Boolean(variant?.inStock && variant.price) && (interval === null || isSignedIn);
  return (
    <div className="mk-add">
      <button
        type="button"
        className="mk-button"
        disabled={!canBuy || task.isRunning}
        onClick={() => void task.run()}
      >
        {!variant
          ? t("product.choose")
          : variant.inStock
            ? (label ?? t("product.addToCart"))
            : t("product.soldOut")}
      </button>
      <ErrorMessage>{task.error}</ErrorMessage>
    </div>
  );
}

/** Keeps the button at hand on a phone, once the first one is out of sight. */
export function StickyBuyBar({ children }: { children: ReactNode }) {
  const { product } = useSelection();
  const area = useRef<HTMLDivElement>(null);
  const [isShown, setShown] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) =>
      setShown(!entry!.isIntersecting && entry!.boundingClientRect.top < 0),
    );
    observer.observe(area.current!);
    return () => observer.disconnect();
  }, []);
  return (
    <>
      <div ref={area}>{children}</div>
      <div className="mk-sticky" hidden={!isShown}>
        <span className="mk-sticky-title">{product.title}</span>
        <SelectedPrice />
        <AddToCart />
      </div>
    </>
  );
}

/** When the product would arrive if it were ordered today, and what delivery costs. */
export function DeliveryEstimate() {
  const { variant, unitPrice: price, quantity } = useSelection();
  const { region, locale, t, money, date } = useStore();
  const country = locale.split("-")[1]?.toLowerCase() ?? region.countries[0]!;
  const total = price ? price.amount * quantity : 0;
  const [methods, setMethods] = useState<DeliveryMethod[] | null>(null);
  useEffect(() => {
    if (!variant) return;
    let isCurrent = true;
    storeApi<{ methods: DeliveryMethod[] }>("delivery-estimate", {
      query: { country, variant_id: variant.id, total },
    })
      .then((answer) => isCurrent && setMethods(answer.methods))
      .catch(() => undefined);
    return () => {
      isCurrent = false;
    };
  }, [variant, country, total]);
  const [cheapest] = methods ?? [];
  return (
    // The space is kept, so that the page does not move when the answer arrives.
    <p className="mk-delivery" aria-live="polite">
      {cheapest ? (
        <>
          <span>
            {t("delivery.estimate", { from: date(cheapest.from), to: date(cheapest.to) })}
          </span>{" "}
          <span>
            {cheapest.price > 0
              ? t("delivery.price", { price: money(cheapest.price, cheapest.currency_code) })
              : t("delivery.free")}
          </span>
        </>
      ) : (
        methods && t("delivery.none")
      )}
    </p>
  );
}

/** Payment methods, returns and security, right above the button. */
export function TrustBar({ paymentMethods }: { paymentMethods: string[] }) {
  const { config, t } = useStore();
  return (
    <ul className="mk-trust" aria-label={t("trust.label")}>
      <li>{t("trust.payment", { methods: paymentMethods.join(", ") })}</li>
      <li>{t("trust.returns", { days: config.returnDays })}</li>
      <li>{t("trust.secure")}</li>
    </ul>
  );
}
