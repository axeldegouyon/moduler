"use client";

import { type ComponentType, lazy } from "react";
import type { PaymentSession } from "../data/types.js";
import type { PaymentRenderers } from "../client/store.js";

/** What a payment provider's component receives. Nothing is charged before the visitor pays. */
export interface PaymentRendererProps {
  amount: number;
  currency: string;
  /** The card must be saved, because the cart holds a subscription. */
  mustSaveCard: boolean;
  /** The visitor is signed in and may choose to save their card. */
  canSaveCard: boolean;
  /**
   * Check that the visitor agreed to what the order needs, then open the payment.
   * Resolves to null when something is still missing.
   */
  start: (options?: { saveCard?: boolean }) => Promise<PaymentSession | null>;
  /** Place the order once the provider has accepted the payment. */
  finish: () => Promise<void>;
  /** Where a bank sends the visitor back. */
  returnUrl: string;
}

const RENDERERS: Record<string, ComponentType<PaymentRendererProps>> = {
  // Each provider's script loads only at the payment step.
  stripe: lazy(() => import("./stripe.js")),
  paypal: lazy(() => import("./paypal.js")),
  system: lazy(() => import("./test-payment.js")),
};

/**
 * Pick the components of a region's payment providers.
 *
 * @param providers The region's providers, in the order of the store config.
 * @param extra The components of the store's other providers.
 * @param onlyCards Whether only a saved card can pay, as for a subscription.
 * @returns The providers that can be shown, with their component.
 */
export function renderersOf(
  providers: readonly string[],
  extra: PaymentRenderers,
  onlyCards: boolean,
): { provider: string; Renderer: ComponentType<PaymentRendererProps> }[] {
  return providers.flatMap((provider) => {
    const Renderer = extra[provider] ?? RENDERERS[provider];
    return Renderer && (!onlyCards || provider === "stripe") ? [{ provider, Renderer }] : [];
  });
}
