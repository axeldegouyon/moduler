"use client";

import type { PaymentRendererProps } from "@modulerjs/config/browser";
import { type ComponentType, lazy } from "react";
import type { PaymentRenderers } from "../client/store.js";

const RENDERERS: Record<string, ComponentType<PaymentRendererProps>> = {
  // Stripe's script loads only at the payment step.
  stripe: lazy(() => import("./stripe.js")),
  system: lazy(() => import("./test-payment.js")),
};

/**
 * Pick the components of a region's payment providers.
 *
 * @param providers The region's providers, in the order of the store config.
 * @param extra The components of the payment integrations.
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
