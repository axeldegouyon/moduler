# Add a payment provider

Stripe and PayPal are built in. Another provider needs a Medusa package for the backend and a React component for the checkout. Orders, refunds and events do not change.

## 1. Backend

Install the provider's Medusa package, or write one on Medusa's `AbstractPaymentProvider`. `@moduler/payment-paypal` is an example. Then declare it in `apps/backend/medusa-config.ts`:

```ts
modulerMedusaConfig({
  config,
  supplierAdapters,
  integrations,
  onError: reportError,
  paymentProviders: [
    { resolve: "medusa-payment-sample", id: "sample", options: { apiKey: process.env.SAMPLE_KEY } },
  ],
});
```

A provider with the id `stripe` or `paypal` replaces the built-in one.

## 2. Store config

List it in the regions that use it, with the id that Medusa gives it, `pp_<identifier>_<id>`:

```ts
paymentProviders: ["stripe", "pp_sample_sample"],
```

Run `npm run seed` to enable it in the regions.

## 3. Checkout

Write a client component that receives `PaymentRendererProps`, and give it to `StoreProvider` in `apps/storefront/src/app/[locale]/layout.tsx` through a client component of the store:

```tsx
<StoreProvider paymentRenderers={{ pp_sample_sample: SamplePayment }} …>
```

| Property | Use |
|---|---|
| `start()` | Checks what the customer must agree to and opens the payment. `null` means that something is missing: stop there |
| `finish()` | Places the order once the provider has accepted the payment |
| `returnUrl` | Where a bank sends the customer back |

Load the provider's script inside the component, so that it loads only at the payment step. Then allow its origins in `apps/storefront/src/proxy.ts`, or the browser blocks it:

```ts
storeProxy(settings, { isDevelopment, imageHosts, paymentOrigins: ["https://js.example.com"] });
```
