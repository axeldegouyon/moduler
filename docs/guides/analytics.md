# Analytics and advertising

| Tool | Without a choice | With analytics consent | With marketing consent |
|---|---|---|---|
| Umami: visits, funnel, revenue | Yes, without any cookie | Yes | Yes |
| Umami: session replay | No | Yes | No |
| Meta Pixel and Conversions API | No | No | Yes |
| Your own tool | Only if it stores nothing and follows nobody | As it declares | As it declares |

`analytics.adapterKey` chooses what measures the visits: `none`, `umami` or a tracker of your own. Meta is set apart from it.

## Umami

1. Add `analytics` to `COMPOSE_PROFILES` in `.env`, then `docker compose up -d`.
2. Open `https://<STATS_ADDRESS>`, sign in as `admin` with the password `umami`, and change it at once.
3. Add the website, fill in the settings, and run `docker compose up -d` again:

```sh
STORE_ANALYTICS_ADAPTER_KEY=umami
STORE_ANALYTICS_UMAMI_SCRIPT_URL=https://<STATS_ADDRESS>/script.js
STORE_ANALYTICS_UMAMI_WEBSITE_ID=…
```

4. Create a funnel report with the events `product_view`, `add_to_cart`, `checkout_start` and `purchase`. Filter it by `utm_source` to compare campaigns.

The revenue and attribution reports read the value of `purchase`. No event holds an order number or personal data.

**Replays.** Set `STORE_FLAGS_SESSION_REPLAY=true`, then turn replays on in the website's settings in Umami, with the strict masking level and the sample rate you want. Umami decides on the masking: check it there before the first visit is recorded.

## Meta

1. Set `STORE_ANALYTICS_META_PIXEL_ID`, `STORE_FLAGS_META_CAPI=true` and `META_CAPI_ACCESS_TOKEN` in `.env`.
2. Check the events in Meta's test tool. The browser and the server send the same `event_id`, so Meta counts each event once.
3. Meta retires each version of its API after about two years: raise `STORE_ANALYTICS_META_API_VERSION` before that.

Never add health or skin data to an event. Events accept only the properties listed in `@moduler/config`.

## Use another tool in the browser

Write a `Tracker` in `apps/storefront/src/lib/trackers.ts`:

```ts
"use client";

import { loadScript, type TrackerFactory } from "@moduler/storefront-kit";

export const trackers: Readonly<Record<string, TrackerFactory>> = {
  sample: ({ analytics }) => [
    {
      purposes: ["analytics"],
      start: () => void loadScript(`https://sample.example.com/${analytics.settings.site}.js`),
      track: (event) => window.sample?.(event.name, event.properties),
    },
  ],
};
```

```sh
STORE_ANALYTICS_ADAPTER_KEY=sample
STORE_ANALYTICS_SETTINGS='{"site":"abc"}'
STORE_ANALYTICS_ORIGINS=https://sample.example.com
```

- `purposes` lists the choices that let it start; one of them is enough. Leave it empty only for a tool that stores nothing on the device and recognizes nobody.
- `origins` lists where the script comes from and where it sends its data. The browser blocks every other address.
- The browser receives `settings`: put no secret there.
- Describe the tool in the cookie policy, and raise its `version`.

## Use another tool on the server

An `EventSink` receives the store's events from the outbox, with retries. Install it in `apps/backend/src/integrations.ts` and turn it on by its name with `STORE_ANALYTICS_SINKS=sample`:

```ts
sinks: { sample: ({ config, env }) => new SampleSink(config.analytics.settings, env.SAMPLE_KEY!) },
```

Its `purpose` is the consent it needs: Moduler does not send it the events of the others. List its secrets in `analytics.credentialsEnv`, and add them to `x-backend` in `compose.yaml`.

Without any code, **Outgoing webhooks** in the admin sends chosen events to any HTTPS address. The purpose `MARKETING` limits them to people who agreed. The `x-moduler-signature` header is `t=<timestamp>,v1=<HMAC-SHA256 of "<timestamp>.<body>">`: verify it, and drop an `event_id` you already have. List each recipient in the store's privacy policy.

## After each change of theme or app

`npm run e2e` buys a product and checks that the store records its steps for a visitor who agrees, and nothing for one who refuses. Run it on staging with `STORE_URL=https://<staging address>`, then look at your analytics tool and at Meta's test tool: the tests have no access to them.
