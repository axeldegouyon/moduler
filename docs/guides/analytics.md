# Analytics and advertising

| Tool | Without a choice | With analytics consent | With marketing consent |
|---|---|---|---|
| Umami: visits, funnel, revenue | Yes, without any cookie | Yes | Yes |
| Umami: session replay | No | Yes | No |
| Meta Pixel and Conversions API | No | No | Yes |
| Google Ads: conversions and remarketing | No | No | Yes |
| Your own tool | Only if it stores nothing and follows nobody | As it declares | As it declares |

`STORE_ANALYTICS_ADAPTER_KEYS` names the tools the store uses, such as `umami,meta,googleTag`. Visitors are asked only for the consent these tools need, and see no banner when they need none.

## Umami

1. Add `analytics` to `COMPOSE_PROFILES` in `.env`, then `docker compose up -d`.
2. Open `https://<STATS_ADDRESS>`, sign in as `admin` with the password `umami`, and change it at once.
3. Add the website, fill in the settings, and run `docker compose up -d` again:

```sh
STORE_ANALYTICS_ADAPTER_KEYS=umami
STORE_ANALYTICS_UMAMI_SCRIPT_URL=https://<STATS_ADDRESS>/script.js
STORE_ANALYTICS_UMAMI_WEBSITE_ID=…
```

4. Create a funnel report with the events `product_view`, `add_to_cart`, `checkout_start` and `purchase`. Filter it by `utm_source` to compare campaigns.

The revenue and attribution reports read the value of `purchase`. No event holds an order number or personal data.

**Replays.** Set `STORE_ANALYTICS_UMAMI_SESSION_REPLAY=true`, then turn replays on in the website's settings in Umami, with the strict masking level and the sample rate you want. Umami decides on the masking: check it there before the first visit is recorded.

**Umami elsewhere.** When the data goes to another address than the script, set `STORE_ANALYTICS_UMAMI_HOST_URL`.

## Meta

1. Add `meta` to `STORE_ANALYTICS_ADAPTER_KEYS`, and set `STORE_ANALYTICS_META_PIXEL_ID` and `META_CAPI_ACCESS_TOKEN` in `.env`.
2. Check the events in Meta's test tool: put its code in `STORE_ANALYTICS_META_TEST_EVENT_CODE`, and remove it afterwards. The browser and the server send the same `event_id`, so Meta counts each event once.
3. Meta retires each version of its API after about two years. An update of the package brings the new one; `STORE_ANALYTICS_META_API_VERSION` sets it by hand.

Never add health or skin data to an event. Events accept only the properties listed in `@modulerjs/config`.

## Google Ads

1. In Google Ads, create a conversion for purchases, with the Google tag and a value that changes with each order.
2. Add `googleTag` to the tools, with the two parts of the `send_to` value that Google gives, `AW-…/…`:

```sh
STORE_ANALYTICS_ADAPTER_KEYS=umami,googleTag
STORE_ANALYTICS_GOOGLE_TAG_TAG_ID=AW-123456789
STORE_ANALYTICS_GOOGLE_TAG_PURCHASE_LABEL=…
```

The tag loads only after marketing consent, and tells Google that consent (basic Consent Mode). Product views, carts and purchases also feed remarketing, with Medusa's product id as the item id: use the same id in your product feed.

## Another tool

[Connect another service](integrations.md) explains how to add a tool in the browser, on the server or both.

Without any code, **Outgoing webhooks** in the admin sends chosen events to any HTTPS address. The purpose `MARKETING` limits them to people who agreed. When no other tool asks for that consent, tick **Marketing** in the admin, under **Store settings**, **Consent**, or nobody can give it. The `x-moduler-signature` header is `t=<timestamp>,v1=<HMAC-SHA256 of "<timestamp>.<body>">`: verify it, and drop an `event_id` you already have. List each recipient in the store's privacy policy.

## After each change of theme or app

`npm run e2e` buys a product and checks that the store records its steps for a visitor who agrees, and nothing for one who refuses. Run it on staging with `STORE_URL=https://<staging address>`, then look at your analytics tools: the tests have no access to them.
