# Analytics and advertising

| Tool | Without a choice | With analytics consent | With marketing consent |
|---|---|---|---|
| Umami: visits, funnel, revenue | Yes, without any cookie | Yes | Yes |
| Umami: session replay | No | Yes | No |
| Meta Pixel and Conversions API | No | No | Yes |

## Umami

1. Add `analytics` to `COMPOSE_PROFILES` in `.env`, then `docker compose up -d`.
2. Open `https://<STATS_ADDRESS>`, sign in as `admin` with the password `umami`, and change it at once.
3. Add the website, then set `analytics.umami` in `store/store.config.ts` with `scriptUrl` (`https://<STATS_ADDRESS>/script.js`) and `websiteId`.
4. Create a funnel report with the events `product_view`, `add_to_cart`, `checkout_start` and `purchase`. Filter it by `utm_source` to compare campaigns.

The revenue and attribution reports read the value of `purchase`. No event holds an order number or personal data.

**Replays.** Set `flags.sessionReplay` to `true`, then turn replays on in the website's settings in Umami, with the strict masking level and the sample rate you want. Umami decides on the masking: check it there before the first visit is recorded.

## Meta

1. Set `analytics.metaPixelId` and `flags.metaCapi` in the store config, and `META_CAPI_ACCESS_TOKEN` in `.env`.
2. Check the events in Meta's test tool. The browser and the server send the same `event_id`, so Meta counts each event once.

Never add health or skin data to an event. Events accept only the properties listed in `@moduler/config`.

## Other tools

In the admin, **Outgoing webhooks** sends chosen events to any HTTPS address. The purpose `MARKETING` limits them to people who agreed. The `x-moduler-signature` header is `t=<timestamp>,v1=<HMAC-SHA256 of "<timestamp>.<body>">`: verify it, and drop an `event_id` you already have. List each recipient in the store's privacy policy.

## After each change of theme or app

`npm run e2e` buys a product and checks that the store records its steps for a visitor who agrees, and nothing for one who refuses. Run it on staging with `STORE_URL=https://<staging address>`, then look at Umami and at Meta's test tool: the tests have no access to them.
