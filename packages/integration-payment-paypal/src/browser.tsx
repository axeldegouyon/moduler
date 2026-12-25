"use client";

import { PayPalButtons, PayPalScriptProvider } from "@paypal/react-paypal-js/sdk-v5";
import type { PaymentRendererProps } from "@modulerjs/config/browser";
import type { PayPalBrowserSettings } from "./index.js";
import { paypalLocale } from "./locale.js";

/** PayPal's own buttons, with Pay Later where PayPal offers it. */
export default function PayPalPayment(props: PaymentRendererProps<PayPalBrowserSettings>) {
  const { settings, amount, currency, locale, offersPayLater, start, finish, fail } = props;
  return (
    <PayPalScriptProvider
      options={{
        clientId: settings.clientId,
        currency: currency.toUpperCase(),
        intent: "authorize",
        components: "buttons",
        // Cards go through Stripe, so that customers see one card form.
        disableFunding: offersPayLater ? "card,credit" : "card,credit,paylater",
        ...(offersPayLater && { enableFunding: "paylater" }),
        locale: paypalLocale(locale),
      }}
    >
      <PayPalButtons
        style={{ layout: "vertical", label: "pay" }}
        forceReRender={[amount, currency]}
        createOrder={async () => {
          fail(null);
          const session = await start();
          if (!session) throw new Error("Not ready to pay");
          return session.data.id as string;
        }}
        onApprove={finish}
        onError={() => fail()}
      />
    </PayPalScriptProvider>
  );
}
