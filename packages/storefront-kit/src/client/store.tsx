"use client";

import {
  type ComponentType,
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { type Translate, translator } from "@modulerjs/languages";
import type { MessageKey, Messages } from "@modulerjs/languages/interface";
import type { PaymentRendererProps } from "@modulerjs/config/browser";
import { type PublicConfig, regionOf } from "../data/public-config.js";
import type { Cart } from "../data/types.js";
import { formatDate, formatPrice } from "./format.js";
import { track } from "../tracking/track.js";
import { storeApi } from "./api.js";

export type PaymentRenderers = Readonly<Record<string, ComponentType<PaymentRendererProps>>>;

interface AddInput {
  variantId: string;
  quantity?: number;
  /** Subscribe instead of buying once. */
  intervalDays?: number;
}

interface CartActions {
  cart: Cart | null;
  /** False until the first answer of the server. */
  isReady: boolean;
  isSignedIn: boolean;
  itemCount: number;
  isOpen: boolean;
  setOpen: (isOpen: boolean) => void;
  /** Replace the cart after an action that returned a new one. */
  setCart: (cart: Cart | null) => void;
  refresh: () => Promise<Cart | null>;
  add: (input: AddInput) => Promise<void>;
  /** Change a quantity; zero removes the item. */
  change: (itemId: string, quantity: number) => Promise<void>;
  /** Apply a code, or remove it when it is empty. Returns why it was refused, or null. */
  applyCode: (code: string) => Promise<string | null>;
}

export interface StoreContextValue {
  config: PublicConfig;
  locale: string;
  region: PublicConfig["regions"][number];
  t: Translate<MessageKey>;
  /** Write a price in the reader's way. */
  money: (amount: number, currency?: string) => string;
  date: (value: string, withYear?: boolean) => string;
  /** Build the address of a page in the current language. */
  href: (path: string) => string;
  paymentRenderers: PaymentRenderers;
  /** The version of the cookie policy visitors agree to. */
  policyVersion: string;
}

const StoreContext = createContext<StoreContextValue | null>(null);
const CartContext = createContext<CartActions | null>(null);

/**
 * Give every component the store's public config, texts and cart.
 *
 * @param props The config, the locale, its texts, and the components of the payment
 *   integrations.
 */
export function StoreProvider(props: {
  config: PublicConfig;
  locale: string;
  messages: Messages;
  policyVersion: string;
  paymentRenderers?: PaymentRenderers;
  children: ReactNode;
}) {
  const { config, locale, messages, policyVersion, children } = props;
  const { paymentRenderers = NO_RENDERERS } = props;
  const value = useMemo((): StoreContextValue => {
    const region = regionOf(config, locale);
    return {
      config,
      locale,
      region,
      t: translator<MessageKey>(messages, locale),
      money: (amount, currency = region.currency) => formatPrice(amount, currency, locale),
      date: (day, withYear) => formatDate(day, locale, withYear),
      href: (path) => `/${locale}${path === "/" ? "" : path}`,
      paymentRenderers,
      policyVersion,
    };
  }, [config, locale, messages, paymentRenderers, policyVersion]);
  return (
    <StoreContext.Provider value={value}>
      <CartProvider locale={locale}>{children}</CartProvider>
    </StoreContext.Provider>
  );
}

const NO_RENDERERS: PaymentRenderers = {};

/** Holds the cart, which the server keeps. */
function CartProvider({ locale, children }: { locale: string; children: ReactNode }) {
  const [cart, setCart] = useState<Cart | null>(null);
  const [isReady, setReady] = useState(false);
  const [isSignedIn, setSignedIn] = useState(false);
  const [isOpen, setOpen] = useState(false);
  const query = useMemo(() => ({ locale }), [locale]);

  const refresh = useCallback(async () => {
    const answer = await storeApi<{ cart: Cart | null; signed_in: boolean }>("cart", { query });
    setCart(answer.cart);
    setSignedIn(answer.signed_in);
    setReady(true);
    return answer.cart;
  }, [query]);

  // An empty cart shows nothing worse than a visitor's first visit, so a failure is not shown.
  useEffect(() => void refresh().catch(() => setReady(true)), [refresh]);

  const actions = useMemo(
    (): CartActions => ({
      cart,
      isReady,
      isSignedIn,
      itemCount: cart?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0,
      isOpen,
      setOpen,
      setCart,
      refresh,
      add: async ({ variantId, quantity = 1, intervalDays }) => {
        const answer = await storeApi<{ cart: Cart }>("cart/items", {
          method: "POST",
          query,
          body: { variant_id: variantId, quantity, interval_days: intervalDays },
        });
        setCart(answer.cart);
        setOpen(true);
        track("cart.updated", cartEvent(answer.cart));
      },
      change: async (itemId, quantity) => {
        const answer = await storeApi<{ cart: Cart }>(`cart/items/${itemId}`, {
          method: "POST",
          query,
          body: { quantity },
        });
        setCart(answer.cart);
      },
      applyCode: async (code) => {
        const answer = await storeApi<{ cart: Cart | null; reason: string | null }>("cart/code", {
          method: "POST",
          query,
          body: { code },
        });
        setCart(answer.cart);
        return answer.reason;
      },
    }),
    [cart, isReady, isSignedIn, isOpen, query, refresh],
  );
  return <CartContext.Provider value={actions}>{children}</CartContext.Provider>;
}

/** @param cart A cart. @returns The properties of its events. */
export function cartEvent(cart: Cart) {
  return {
    cart_id: cart.id,
    items: cart.items.map((item) => ({
      product_id: item.product_id,
      variant_id: item.variant_id,
      quantity: item.quantity,
      unit_price: item.unit_price,
    })),
    value: cart.total,
    currency: cart.currency,
  };
}

/** @returns The store's config, texts and formats. @throws {Error} Outside `StoreProvider`. */
export function useStore(): StoreContextValue {
  const value = useContext(StoreContext);
  if (!value) throw new Error("Wrap the page in <StoreProvider>");
  return value;
}

/** @returns The cart and what can be done with it. @throws {Error} Outside `StoreProvider`. */
export function useCart(): CartActions {
  const value = useContext(CartContext);
  if (!value) throw new Error("Wrap the page in <StoreProvider>");
  return value;
}

/**
 * Run an effect once, even when React mounts the component twice in development.
 *
 * @param effect The effect.
 */
export function useOnce(effect: () => void): void {
  const hasRun = useRef(false);
  useEffect(() => {
    if (hasRun.current) return;
    hasRun.current = true;
    effect();
    // The effect is meant to run only once, whatever it reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
