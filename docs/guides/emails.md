# Emails and campaigns

The store's Dittofeed sends every email. Moduler creates a neutral version of each one, in English and French, that you rewrite there.

## 1. Set it up

1. Start Dittofeed: add `marketing` to `COMPOSE_PROFILES` in `.env`, then `docker compose up -d`.
2. Open `https://<MARKETING_ADDRESS>` and sign in with `DITTOFEED_PASSWORD`.
3. In its settings, connect an email provider in the EU, such as Amazon SES or Resend, and set the default sender. Publish the SPF, DKIM and DMARC records it gives for your domain.
4. Copy the write key to `DITTOFEED_WRITE_KEY`, with its `Basic ` at the start, and create an admin key for `DITTOFEED_ADMIN_KEY`.
5. In `store/store.config.ts`, set `analytics.dittofeed`: `url` is `http://dittofeed:3000`, `workspaceId` is in Dittofeed's settings, and `marketingGroupId` is a new identifier that `uuidgen` makes.
6. Build and start the store again, then create the emails:

```sh
docker compose up -d --build
docker compose exec backend medusa exec ./src/scripts/emails.js
```

In development, the command is `npm run emails`.

## 2. Write your emails

Each email is a template and a journey named `moduler.<name>`. The command never changes one that exists, so run it again after an upgrade to add the new ones.

| Kind | Emails | State |
|---|---|---|
| About an order | `order_placed`, `order_preparing`, `order_shipped`, `order_delivered`, `order_cancelled`, `order_refunded`, `withdrawal_acknowledged` | Started |
| Account and privacy | `customer_sign_in`, `privacy_confirm`, `contact_message`, and those about subscriptions, affiliates and operators | Started |
| Campaigns | `cart_abandoned`, `browse_abandoned`, `how_to_use`, `review_request`, `cross_sell`, `customer_inactive` | To review and start |

- Keep the withdrawal link in every email about an order: EU law requires it.
- Keep marketing content out of the first two kinds: they are sent whether or not the person agreed to it.
- In a template, put a value that may be missing inside `{% if %}`. Dittofeed does not send an email that uses a missing value.
- Text that a visitor typed must go through the `escape` filter.

## 3. Start the campaigns

Review the texts, then start each journey in Dittofeed. Campaigns go only to people in the marketing group, that is, who agreed. Each email carries an unsubscribe link and the one-click header, and the store reads the refusals every hour.

The delays are in `lifecycle` in the store config. For a code in the third cart email and in the last inactivity email, create a promotion in the admin and name it in `lifecycle.couponTemplates`: each person gets their own single-use copy.

A profile uses the store's default language until Dittofeed has computed it, about a minute after the first event.
