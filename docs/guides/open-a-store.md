# Open a store

You get a store that takes a test order on your computer, then replace what is specific to your brand.

## Before you start

You need Node.js 22.23.4 or later, Docker, and a repository of your own: open `moduler-web-template` on GitHub and choose **Use this template**.

## 1. Run the store

```sh
npm ci
npm run setup      # writes .env, with random secrets
npm run services   # starts PostgreSQL in Docker
npm run migrate
npm run configure  # settings, supplier, regions, languages, public key
npm run demo       # sample products and settings, only in an empty store
npm run dev
```

The storefront is on <http://localhost:3000> and the admin on <http://localhost:9000/app>. Orders are placed without money and sent to a simulated supplier.

To read the emails the store sends, run a test mailbox such as Mailpit and point the [SMTP settings](emails.md) to it.

Create your account, then set up a second factor in your profile: the admin stays closed without one.

```sh
OPERATOR_EMAIL=you@example.com OPERATOR_PASSWORD="at least 12 characters" npm run operator
```

It makes you an owner. Do not use `medusa user`: its accounts have no role, and the admin refuses them.

## 2. Make it yours

| What | Where |
|---|---|
| Name, company, shipping prices, returns, delays, features | The admin, **Store settings** |
| Regions with their currency and VAT, languages | `store/store.config.ts` |
| Domain, payments, emails and the other services | `.env`, explained in `.env.example` |
| Products, categories, bundles, prices, safety information | The admin, or a [catalog file](#import-a-catalog) |
| Pages, articles, pictures, texts for search engines | The admin. See [Pages, blog and pictures](pages.md) |
| First version of the legal pages, in every language | `store/content/<language>/*.mdx` |
| Texts of the home, menus and product page | `store/messages/<language>.ts`. See [Languages](languages.md) |
| Colours, type, spacing, radius | `apps/storefront/src/theme.css` |
| Header, footer, page layouts | The theme. See [Themes](themes.md) |
| Pictures | `apps/storefront/public/images/` |

[Change the settings](settings.md) says where each setting is, and why.

The backend and the storefront refuse to start when the config file is wrong or a secret is missing, and name it. The storefront's build fails when a legal page is missing in a language or a page is wrong.

Have the legal texts checked by counsel: those of the starter are samples.

### Import a catalog

Copy `demo/catalog.json` to `local/`, with your pictures next to it, and write your products in it. Git ignores `local/`: a private catalog stays on your computer.

```sh
npm run import -- local/catalog.json
```

Running it again changes only what differs, by handle and SKU. On a server, `local/` is available to the `migrate` container:

```sh
docker compose run --rm migrate medusa exec ./src/scripts/import.js local/catalog.json
```

### Sell by subscription

1. In the admin, under **Store settings**, turn **Subscriptions** on. They need [Stripe](#3-take-real-payments), which saves the customer's card.
2. On the page of a product in the admin, open **Subscription**, tick **Offer this product by subscription** and give its intervals in days, such as `14, 30, 45`. Each product has its own, and each interval must be longer than the notice before a charge, 3 days by default.

In a catalog file, the same list is `"subscriptionIntervalsDays": [14, 30, 45]`. A product without it is sold once only, and an import replaces what was chosen in the admin.

**When you remove an interval**, or stop the subscriptions to a product, the customers who have it receive one more delivery, then their subscription ends. The email before that delivery tells them. They can keep the subscription by choosing an interval that the product still has.

**When you turn subscriptions off**, every subscriber gets this last delivery and its email. To stop all payments at once instead, cancel the subscriptions in the admin first.

The terms of sale of the starter have a sample section about subscriptions: have it checked, or remove it when you sell none.

## 3. Take real payments

1. In `.env`, set `STORE_PAYMENTS_PROVIDERS` to `stripe`, `paypal` or both, in place of `system`, and fill in their accounts: `STORE_PAYMENTS_STRIPE_…`, `STORE_PAYMENTS_PAYPAL_…`. A region can have its own list, with `STORE_PAYMENTS_REGION_PROVIDERS`.
2. Set their secrets next to them. The names are in `.env.example`.
3. Create the webhooks at the providers. They reach the admin's address:

| Provider | Address | Events |
|---|---|---|
| Stripe | `/hooks/payment/stripe_stripe` | `payment_intent.amount_capturable_updated`, `payment_intent.succeeded`, `payment_intent.payment_failed`, `charge.dispute.created`, `charge.dispute.updated`, `charge.dispute.closed` |
| PayPal | `/hooks/payment/paypal_paypal` | `CHECKOUT.ORDER.APPROVED`, `PAYMENT.AUTHORIZATION.CREATED`, `PAYMENT.CAPTURE.COMPLETED`, `PAYMENT.CAPTURE.DECLINED`, `CUSTOMER.DISPUTE.CREATED`, `CUSTOMER.DISPUTE.UPDATED`, `CUSTOMER.DISPUTE.RESOLVED` |
| Stripe Connect, for affiliate payouts | `/hooks/moduler/payouts/stripe` | `account.updated`, `transfer.reversed` |
| PayPal Payouts, for affiliate payouts | `/hooks/moduler/payouts/paypal` | `PAYMENT.PAYOUTS-ITEM.*`, `PAYMENT.PAYOUTSBATCH.DENIED` |

4. Fill in **Store settings**, **Invoices**: see [Invoices, VAT and disputes](invoices-and-disputes.md).
5. Place an order with the provider's test account before you use live keys.

## 4. Connect the supplier

The sandbox supplier is for development only. Write a connector with the [supplier guide](supplier-adapter.md), or [place the orders by hand](supplier-adapter.md#place-orders-by-hand): every order then waits in the admin for an operator.

## 5. Go live

Use `npm run deploy` and the [operations guide](operations.md) to put the store on a server, then the [emails](emails.md) and [analytics](analytics.md) guides. To use other services than theirs, see [Connect another service](integrations.md). A store sends no email until `STORE_EMAIL_ADAPTER_KEY` is set: customers get no confirmation and cannot sign in.
