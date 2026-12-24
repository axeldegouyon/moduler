# Emails and campaigns

Two settings choose who sends the emails. They are independent.

| Setting | Sends | Built in |
|---|---|---|
| `email.adapterKey` | What customers wait for: orders, sign-in, privacy, subscriptions, and the alerts of operators | `none`, `smtp`, `dittofeed` |
| `marketing.adapterKey` | Campaigns: abandoned carts, review requests, offers | `none`, `dittofeed` |

With `smtp` and `none`, the store sends every order email and no campaign. Another service needs an [adapter](#use-another-service).

## SMTP

Any email provider works, such as Amazon SES, Brevo or Resend. Moduler holds the texts, in English and French.

```sh
STORE_EMAIL_ADAPTER_KEY=smtp
STORE_EMAIL_SMTP_HOST=smtp.example.com
STORE_EMAIL_SMTP_PORT=587
STORE_EMAIL_SMTP_USER=store
SMTP_PASSWORD=…
STORE_EMAIL_FROM_ADDRESS=orders@example.com
```

- Publish the SPF, DKIM and DMARC records your provider gives for your domain.
- The connection must be encrypted. Port 465 needs `STORE_EMAIL_SMTP_IMPLICIT_TLS=true`. For a test mailbox on your computer, set `STORE_EMAIL_SMTP_ALLOW_PLAIN_TEXT=true`.
- An order email that is refused is tried again for a day. The others are not: the person asks again.

To change the texts or add a language, install `smtp` again with your own words in `apps/backend/src/integrations.ts`. What you leave out keeps its default:

```ts
import { SmtpMailer } from "@moduler/medusa-plugin/integrations";

export const integrations: IntegrationAdapters = {
  mailers: { smtp: (context) => new SmtpMailer(context, { de: { order_placed: orderPlaced } }) },
};
```

## Dittofeed

Dittofeed can send the campaigns, or every email. You then write them in its editor.

1. Start it: add `marketing` to `COMPOSE_PROFILES` in `.env`, then `docker compose up -d`.
2. Open `https://<MARKETING_ADDRESS>` and sign in with `DITTOFEED_PASSWORD`.
3. In its settings, connect an email provider in the EU, such as Amazon SES or Resend, and set the default sender. Publish the SPF, DKIM and DMARC records it gives for your domain.
4. Copy the write key to `DITTOFEED_WRITE_KEY`, with its `Basic ` at the start, and create an admin key for `DITTOFEED_ADMIN_KEY`.
5. Fill in the settings. The workspace id is in Dittofeed's settings, and the group id is a new identifier that `uuidgen` makes:

```sh
STORE_MARKETING_ADAPTER_KEY=dittofeed
STORE_EMAIL_ADAPTER_KEY=dittofeed   # or keep smtp
STORE_DITTOFEED_URL=http://dittofeed:3000
STORE_DITTOFEED_WORKSPACE_ID=…
STORE_DITTOFEED_MARKETING_GROUP_ID=…
```

6. Start the store again, then create the emails:

```sh
docker compose up -d
docker compose exec backend medusa exec ./src/scripts/emails.js
```

In development, the command is `npm run emails`.

Each email is a template and a journey named `moduler.<name>`. The command never changes one that exists, so run it again after an upgrade to add the new ones.

| Kind | Emails | State |
|---|---|---|
| About an order | `order_placed`, `order_preparing`, `order_shipped`, `order_delivered`, `order_cancelled`, `order_refunded`, `withdrawal_acknowledged` | Started |
| Account and privacy | `customer_sign_in`, `privacy_confirm`, `contact_message`, and those about subscriptions, affiliates and operators | Started |
| Campaigns | `cart_abandoned`, `browse_abandoned`, `how_to_use`, `review_request`, `cross_sell`, `customer_inactive` | To review and start |

- In a template, put a value that may be missing inside `{% if %}`. Dittofeed does not send an email that uses a missing value.
- Text that a visitor typed must go through the `escape` filter.
- A profile uses the store's default language until Dittofeed has computed it, about a minute after the first event.

Review the campaigns, then start each journey in Dittofeed. They go only to people in the marketing group, that is, who agreed. Each email carries an unsubscribe link and the one-click header, and the store reads the refusals every hour.

## Rules for every service

- Keep the withdrawal link in every email about an order: EU law requires it.
- Keep marketing content out of the emails about orders and accounts: they are sent whether or not the person agreed to it.
- The delays of the campaigns are in `lifecycle` in the store config. For a code in the third cart email and in the last inactivity email, create a promotion in the admin and name it in `lifecycle.couponTemplates`: each person gets their own single-use copy.

## Use another service

An adapter is a class that implements an interface of `@moduler/config`.

| Interface | Its work |
|---|---|
| `TransactionalMailer` | `send(message)`: one email, with its template, address, language and values. Throw when the service refuses it: Moduler tries again |
| `MarketingGateway` | Profiles, events, opt-outs and erasure. `listOptOuts` brings the refusals back to the store, and `erase` serves the privacy requests |

Both can have a `setup()`, which `npm run emails` calls. The values each email receives are in `packages/medusa-plugin/src/services/notifications/default-emails/en.ts`.

```ts
// apps/backend/src/integrations.ts
export const integrations: IntegrationAdapters = {
  mailers: { sample: ({ config, env }) => new SampleMailer(config.email.settings, env.SAMPLE_KEY!) },
  marketing: { sample: ({ config, env }) => new SampleMarketing(config.marketing.settings, env.SAMPLE_KEY!) },
};
```

```ts
// store/store.config.ts
email: { adapterKey: "sample", settings: { stream: "orders" }, credentialsEnv: ["SAMPLE_KEY"] },
marketing: { adapterKey: "sample", credentialsEnv: ["SAMPLE_KEY"] },
```

Add the secret to `.env`, to `.env.example` without its value, and to `x-backend` in `compose.yaml`. The backend does not start without it.
