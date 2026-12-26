# Emails and campaigns

Two variables of `.env` choose who sends the emails. They are independent.

| Setting | Sends | Services |
|---|---|---|
| `STORE_EMAIL_ADAPTER_KEY` | What customers wait for: orders, sign-in, privacy, subscriptions, and the alerts of operators | `none`, `smtp`, `dittofeed` |
| `STORE_MARKETING_ADAPTER_KEY` | Campaigns: abandoned carts, review requests, offers | `none`, `dittofeed` |

With `smtp` and `none`, the store sends every order email and no campaign. Another service needs an [integration](integrations.md).

## SMTP

Any email provider works, such as Amazon SES, Brevo or Resend. Moduler holds the texts, in the languages of [`@modulerjs/languages`](languages.md).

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
- The invoice is attached to the order confirmation, and the credit note to the refund email.
- An order email that is refused is tried again for a day. The others are not: the person asks again.

To change the texts or add a language, give your own words to `SmtpMailer` in `apps/backend/src/integrations.ts`. What you leave out keeps its default:

```ts
smtp: (context) => new SmtpMailer(context, { de: { order_placed: orderPlaced } }),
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
STORE_MARKETING_DITTOFEED_URL=http://dittofeed:3000
STORE_MARKETING_DITTOFEED_WORKSPACE_ID=…
STORE_MARKETING_DITTOFEED_MARKETING_GROUP_ID=…
# Only if Dittofeed also sends the emails about orders and accounts:
STORE_EMAIL_ADAPTER_KEY=dittofeed
STORE_EMAIL_DITTOFEED_URL=http://dittofeed:3000
STORE_EMAIL_DITTOFEED_WORKSPACE_ID=…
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
| Account and privacy | `customer_sign_in`, `privacy_confirm`, `contact_message`, `operator_invite`, and those about subscriptions, affiliates and operators | Started |
| Campaigns | `cart_abandoned`, `browse_abandoned`, `how_to_use`, `review_request`, `cross_sell`, `customer_inactive` | To review and start |

- In a template, put a value that may be missing inside `{% if %}`. Dittofeed does not send an email that uses a missing value.
- Text that a visitor typed must go through the `escape` filter.
- Dittofeed cannot attach a file. The customer downloads the invoice from the page of the order, which the email links to.
- A profile uses the store's default language until Dittofeed has computed it, about a minute after the first event.

Review the campaigns, then start each journey in Dittofeed. They go only to people in the marketing group, that is, who agreed. Each email carries an unsubscribe link and the one-click header, and the store reads the refusals every hour.

## Rules for every service

- Keep the withdrawal link in every email about an order: EU law requires it.
- Keep marketing content out of the emails about orders and accounts: they are sent whether or not the person agreed to it.
- The delays of the campaigns are in the admin, under **Store settings**, **Reminders and follow-up emails**. For a code in the third cart email and in the last inactivity email, create a promotion and give its code there: each person gets their own single-use copy.

To use another service, see [Connect another service](integrations.md).
