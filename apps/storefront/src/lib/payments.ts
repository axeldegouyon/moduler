"use client";

import type { PaymentRenderers } from "@modulerjs/storefront-kit";
import { lazy } from "react";

/**
 * What the checkout shows for the payment integrations of `store/integrations.ts`, by name.
 * Each one loads at the payment step only. A component of your own receives the
 * `PaymentRendererProps` of `@modulerjs/config/browser`.
 */
export const paymentRenderers: PaymentRenderers = {
  paypal: lazy(() => import("@modulerjs/module-payment-paypal/browser")),
  sandbox: lazy(() => import("@modulerjs/module-payment-sandbox/browser")),
};
