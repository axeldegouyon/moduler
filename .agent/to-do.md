# To do

## Decisions

- Moduler is public on npm. `README`, `CONTRIBUTING`, `SECURITY` and `LICENSE` are written later, before the first publication.
- Moduler's release is its npm version. The template is what people deploy: each store is its own repository, created from it.
- Pages, theme and integrations live in the store's repository; settings and secrets in `.env` on the server; products, orders and customers in the database.
- `tracking` is part of `analytics`: both use the `Tracker` interface, and each tracker declares the consent it needs.
- An integration useful to several stores is a package of Moduler. One made for a single store stays in that store's repository.
- The first supplier is Selfnamed. The others are for the community.

## You

**Before the first store**
- [ ] Choose the licence of Moduler.
- [ ] Create the `@moduler` organisation and the publishing token on npm: see the [release guide](../docs/guides/release-moduler.md).
- [ ] Give the API documents and a test account of Selfnamed.
- [ ] Choose who sends the emails (any SMTP provider, or Dittofeed), and publish SPF, DKIM and DMARC for the domain.
- [ ] Install the Renovate app on the repositories.
- [ ] Give test accounts for what was only tested against simulated answers: Stripe, PayPal, Stripe Connect, PayPal Payouts, Meta; then Google Ads.
- [ ] Have each language reviewed by a native speaker.

**With counsel**
- [ ] How long a proof of consent is kept (`STORE_RETENTION_CONSENT_DAYS`, 5 years by default).
- [ ] The withdrawal wording of each country.
- [ ] The rules on subscriptions in each market.
- [ ] How long orders are kept in each country, before you turn on `STORE_RETENTION_ORDERS_AUTOMATIC`.
- [ ] The legal pages of the starter, which are samples.

## Agent

In this order. No code starts before the user says so.

### 1. Setup and sample data
- [ ] Split the seed: store setup (regions, taxes, shipping, public key) at every deployment, sample products only on request and in an empty store. Today, the seed runs at every start and can overwrite products edited in the admin.
- [ ] Move the sample products to `demo/`, on GitHub: the browser tests need them.
- [ ] Add a `local/` folder, ignored by Git, for private data and scripts.

### 2. Integration packages
- [ ] Take every external tool out of `medusa-plugin` and `storefront-kit`, which keep the interfaces and the logic.

| Family | First packages | Later |
|---|---|---|
| `integration-analytics-<name>` | Umami, Meta (Pixel and Conversions API), Google Tag | Swetrix, Matomo, PostHog |
| `integration-marketing-<name>` | Dittofeed | Mautic |
| `integration-email-<name>` | SMTP, Dittofeed | |
| `integration-supplier-<name>` | Selfnamed | Printful, CJDropshipping, Spocket, Syncee, BigBuy, AliExpress, Hertwill, email to the supplier |
| `integration-payment-<name>` | PayPal (now `payment-paypal`) | |
| `integration-sms-<name>`, `integration-whatsapp-<name>` | | Through providers; they need their own interface, phone consent and approved templates |

- [ ] Let several trackers run together: `analytics.adapterKey` accepts one name today.
- [ ] Google Tag for Google Ads, beside Meta Pixel: marketing consent, Consent Mode, its own variable, and Google's addresses in the security policy, frames included.
- [ ] Document a custom adapter of each family in the template.
- [ ] Before promising a supplier, check that it gives access to an order API.
- [ ] Hide the cookie banner when no tool of the store needs consent.

### 3. Languages
- [ ] One `@moduler/i18n` package, one folder per language, for every text of Moduler: interface, emails and admin, whose texts are written in its components today. Product translations stay in the database, and pages in the store.
- [ ] Remember the language a visitor chooses. The browser's language, the address and the language saved on orders and customers already work.
- [ ] Plural rules, right-to-left layout for Arabic, and fonts for the other scripts.
- [ ] Add the languages one by one, each reviewed before the next: English (done), French (done), Spanish, German, Italian, Portuguese, Simplified Chinese, Japanese, Arabic, Russian, Dutch, Korean, Turkish, Polish, Hindi, Swedish, Indonesian, Thai, Vietnamese, Ukrainian. A store turns on only those it can support.

### 4. Publication
- [ ] Make the npm packages public (`publishConfig.access`), and remove the npm token from the template, its images and its guides.
- [ ] Publish Moduler, then refresh the template's lockfile, which has no checksum for the `@moduler` packages until then.
- [ ] Make the template a GitHub template repository, with releases and a changelog of what a store has to copy by hand.
- [ ] Keep the template thin: what can be updated goes in the packages.

### 5. Deployment
- [ ] A wizard that deploys with Docker, with three choices:
  - **Deploy with the existing `.env`**: keeps the database, or creates it. When it is empty, offer to restore a backup or to create the admin.
  - **Change the configuration**: edits `.env`, keeps the data.
  - **Create a new store**: asks for the domain, database, email, marketing, analytics, payments, admin account and sample products. On an existing store, it backs up `.env` and the database first and asks for the store's name, then replaces both.
- [ ] The same without questions, from environment variables. The admin password is never kept in `.env`.
- [ ] Automatic deployment: GitHub Actions tests the store and builds its images on the GitHub Container Registry; the server backs up, downloads, migrates and restarts, and returns to the previous images when the health check fails. Migrations stay compatible with the previous version.
- [ ] Renovate: no seven-day wait for the `@moduler` packages, one pull request for all of them, automatic merge for small fixes only.

### 6. Cache
- [ ] Check whether Medusa's query cache is on: its Redis module is installed, but its flag was not found in the configuration.
- [ ] Measure, then add a setting to turn it on or off and one for its duration. Only for products, categories and regions, never for carts, stock, payments, orders or customers. Redis stays needed in production for events, jobs and locks.

### Maintenance
- [ ] Back up Dittofeed's event history (ClickHouse). Its templates and journeys are already saved.
- [ ] From 2026-12-31, update Medusa to 2.25.4 or later: it drops the `cron-parser` version behind the 4 moderate audit findings. It came out on 2026-12-24, and the project waits seven days before it takes a release.
- [ ] Update restic in the backup image once a release fixes its own dependencies: 0.20.0 is the latest.
- [ ] Update Jest and TypeDoc once they take a fixed `minimatch` and `glob`: 30 moderate findings, in development tools only.

## Ideas

- A rate limiter shared through Redis, to run several backends.
- Ask for consent again by itself when the version of the cookie policy changes.
- Delete the inactive prospects of the marketing tool after a period the store sets.
- Delete commissions and affiliates at the end of their legal retention.
- Cancel or withdraw part of an order before it ships.
- Several suppliers in one store.
- Set the schedule of the jobs from the environment.
- More adapters: Brevo, Klaviyo, Plausible.
- Integration families for payouts, reviews and file storage.
- A command that upgrades the files a store copied from the template.
- Edit the pages and the theme from the admin.
