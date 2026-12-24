# To do

## You

**Before the first store**
- [ ] Commit `moduler`, then make the first commit of `moduler-web-template`: it has none yet.
- [ ] Create the npm tokens and publish the packages: see the [release guide](../docs/guides/release-moduler.md). Then run `npm install` in `moduler-web-template` and commit its lockfile, which has no checksum for the `@moduler` packages until then.
- [ ] Choose who sends the emails (any SMTP provider, or Dittofeed), and publish SPF, DKIM and DMARC for the domain.
- [ ] Try with test accounts what was only tested against simulated answers: Stripe, PayPal, Stripe Connect, PayPal Payouts, Meta.
- [ ] Give the API documents of the first supplier: its adapter is not written.

**With counsel**
- [ ] How long a proof of consent is kept (`STORE_RETENTION_CONSENT_DAYS`, 5 years by default).
- [ ] The withdrawal wording of each country.
- [ ] The rules on subscriptions in each market.
- [ ] How long orders are kept in each country, before you turn on `STORE_RETENTION_ORDERS_AUTOMATIC`.
- [ ] The legal pages of the starter, which are samples.

## Agent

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
- More built-in adapters: Brevo, Klaviyo, Matomo, Plausible.
- Emails and interface in German, Spanish and Italian.
