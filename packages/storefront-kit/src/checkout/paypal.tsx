"use client";

import { PayPalButtons, PayPalScriptProvider } from "@paypal/react-paypal-js/sdk-v5";
import { useState } from "react";
import { ErrorMessage } from "../client/form.js";
import { useStore } from "../client/store.js";
import type { PaymentRendererProps } from "./payment.js";

/** PayPal's own buttons, with Pay Later where PayPal offers it. */
export default function PayPalPayment({ amount, currency, start, finish }: PaymentRendererProps) {
  const { config, locale, region, t } = useStore();
  const [error, setError] = useState<string | null>(null);
  const offersPayLater = amount >= (config.payLaterMinimum ?? 0);
  const [language, country] = locale.split("-");
  return (
    <PayPalScriptProvider
      options={{
        clientId: config.paypal!.clientId,
        currency: currency.toUpperCase(),
        intent: "authorize",
        components: "buttons",
        // Cards go through Stripe, so that customers see one card form.
        disableFunding: offersPayLater ? "card,credit" : "card,credit,paylater",
        ...(offersPayLater && { enableFunding: "paylater" }),
        locale: `${language}_${country ?? region.countries[0]!.toUpperCase()}`,
      }}
    >
      <PayPalButtons
        style={{ layout: "vertical", label: "pay" }}
        forceReRender={[amount, currency]}
        createOrder={async () => {
          setError(null);
          const session = await start();
          if (!session) throw new Error("Not ready to pay");
          return session.data.id as string;
        }}
        onApprove={finish}
        onError={() => setError(t("checkout.failed"))}
      />
      <ErrorMessage>{error}</ErrorMessage>
    </PayPalScriptProvider>
  );
}
