# Connect another service

An integration connects a store to an email, marketing, analytics or payment service. Each one is a package, and a store installs only those it wants.

| Family | Packages of Moduler | Setting that chooses |
|---|---|---|
| Email | `integration-email-smtp`, `integration-email-dittofeed` | `email.adapterKey` |
| Marketing | `integration-marketing-dittofeed` | `marketing.adapterKey` |
| Analytics and advertising | `integration-analytics-umami`, `integration-analytics-meta`, `integration-analytics-google-tag` | `analytics.adapterKeys`, one or several |
| Payment | `integration-payment-paypal`. Stripe is built in | `paymentProviders` of each region |

Suppliers have [their own guide](supplier-adapter.md).

## The parts of an integration

| Part | Package entry | Listed in |
|---|---|---|
| Definition: name, settings, secrets, consent, addresses | `.` | `store/integrations.ts` |
| Server side: sends the emails, the events or takes the payments | `./server` | `apps/backend/src/integrations.ts` |
| Browser side of an analytics tool | `./browser` | `apps/storefront/src/lib/trackers.ts` |
| Browser side of a payment provider | `./browser` | `apps/storefront/src/lib/payments.ts` |

To remove an integration, delete its lines from these files and its packages from the `package.json` files. To add yours, write its parts in the store, or in a package of your own.

## 1. The definition

```ts
// store/sample.ts
import { defineIntegration, z } from "@modulerjs/config";

export const sample = defineIntegration({
  family: "analytics",
  name: "sample",
  settings: z.strictObject({ site: z.string(), apiKeyEnv: z.string().default("SAMPLE_KEY") }),
  secrets: ({ apiKeyEnv }) => [apiKeyEnv],
  purposes: () => ["ANALYTICS"],
  receivesEvents: true,
  origins: () => ({
    script: ["https://sample.example.com"],
    connect: ["https://sample.example.com"],
  }),
  forBrowser: ({ site }) => ({ site }),
});
```

| Key | Use |
|---|---|
| `settings` | What the store fills in at `analytics.sample`. Each setting also gets a variable, such as `STORE_ANALYTICS_SAMPLE_SITE` |
| `secrets` | The names of the variables that hold its secrets. The backend does not start without them |
| `purposes` | The consent it needs. Visitors are asked only for what the tools in use need, and see no banner when they need nothing |
| `receivesEvents` | The tool has a server side that receives the store's events |
| `origins` | The addresses its script uses. The browser blocks every other one |
| `forBrowser` | The settings that the browser may see. Put no secret there |

Add it to the list of `store/integrations.ts`, then name it in the config:

```ts
analytics: { adapterKeys: ["umami", "sample"], sample: { site: "abc" } },
```

Add its variables to `.env.example` and `infra/settings.yaml`: `npm test` names those that are missing. Add its secrets to `.env`, to `.env.example` without their value, and to `x-backend` in `compose.yaml`.

## 2. Email or marketing

A class that implements an interface of `@modulerjs/config`:

| Interface | Its work |
|---|---|
| `TransactionalMailer` | `send(message)`: one email, with its template, address, language and values. Throw when the service refuses it: Moduler tries again |
| `MarketingGateway` | Profiles, events, opt-outs and erasure. `listOptOuts` brings the refusals back to the store, and `erase` serves the privacy requests |

```ts
// apps/backend/src/integrations.ts
email: { sample: ({ config, env }) => new SampleMailer(settingsOf(config, sample), env.SAMPLE_KEY!) },
```

Both can have a `setup()`, which `npm run emails` calls. The values each email receives are in `packages/languages/src/languages/en/emails.ts`.

## 3. Analytics

**In the browser**, a function that gives one or several `Tracker`:

```ts
// apps/storefront/src/lib/trackers.ts
import { loadScript, type TrackerFactory } from "@modulerjs/config/browser";

const sampleTrackers: TrackerFactory<{ site: string }> = ({ site }) => [
  {
    purposes: ["analytics"],
    start: () => void loadScript(`https://sample.example.com/${site}.js`),
    track: (event) => window.sample?.(event.name, event.properties),
  },
];

export const trackers: Trackers = { umami: umamiTrackers, sample: sampleTrackers };
```

`purposes` lists the choices that let it start; one of them is enough. Leave it empty only for a tool that stores nothing on the device and recognizes nobody.

**On the server**, an `EventSink` receives the events with retries, for a definition with `receivesEvents: true`:

```ts
// apps/backend/src/integrations.ts
analytics: { sample: ({ config, env }) => new SampleSink(settingsOf(config, sample), env.SAMPLE_KEY!) },
```

Its `purpose` is the consent it needs: Moduler does not send it the events of the others. When both sides receive an event, they get the same `eventId`: send it to the tool, so that it counts one.

Describe the tool in the cookie policy, and raise its `version`.

## 4. Payment

1. Install the provider's Medusa package, or write one on Medusa's `AbstractPaymentProvider`; `packages/integration-payment-paypal` is an example. Then declare it. Its provider must have the same `identifier` as the integration's name:

```ts
// apps/backend/src/integrations.ts
payments: {
  sample: ({ config, env }) => ({
    resolve: "medusa-payment-sample",
    options: { ...settingsOf(config, sample), apiKey: env.SAMPLE_KEY },
  }),
},
```

2. Write the component that the checkout shows, and list it in `apps/storefront/src/lib/payments.ts` with `lazy`, so that the provider's script loads only at the payment step. It receives `PaymentRendererProps`:

| Property | Use |
|---|---|
| `settings` | What `forBrowser` gives |
| `start()` | Checks what the customer must agree to and opens the payment. `null` means that something is missing: stop there |
| `finish()` | Places the order once the provider has accepted the payment |
| `fail()` | Tells the customer that the payment failed |
| `returnUrl` | Where a bank sends the customer back |

3. List it in the regions that use it, and run `npm run configure`:

```ts
paymentProviders: ["stripe", "sample"],
```

Orders, refunds and events do not change.
