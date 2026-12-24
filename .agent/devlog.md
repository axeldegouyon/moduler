# Devlog

## 2026-12-24, self-review

**Done**
- Emails, campaigns and analytics no longer depend on Dittofeed and Umami. Ports `TransactionalMailer`, `MarketingGateway` and `EventSink` in `@moduler/config`, and `Tracker` in the storefront kit. A store installs an adapter and names it in its config.
- New built-in SMTP mailer: a store without Dittofeed sends its emails.
- Every setting of the store config can come from a `STORE_…` variable, in `.env` or Docker, without a new build. The names come from the schema, and a test keeps `.env.example` and `infra/settings.yaml` complete. New settings: length of links and sessions, retention, consent, delays, alerts, backups.
- Products, categories and options are translated through Medusa's Translation Module; the starter's catalog is in English and French.
- Orders can be deleted at the end of their legal retention, with everything that belongs to them (`retention.orders`, off by default).
- `<Setting name="…" />` shows a setting in a page, so that legal texts follow the config. The build now compiles every page, and names the one that is wrong.
- Guides: new one on settings; emails, analytics, operations, suppliers and payments rewritten to match. Diagrams and references updated.

**Fixed**
- Carts that never became an order were kept forever.
- Pages were not refreshed after a change of translation, and an import sent one refresh per product.
- Unpublished products were readable by id through Moduler's product route.
- A code reserved for one customer was accepted when the cart had no email yet.
- A failure on one cart, coupon or retention step stopped the ones after it.
- Payment amounts in currencies with 0 or 3 decimals were wrong in Stripe's form.
- Browser events left for the backend without any tool to receive them, and with the browser's name.
- The storefront accepted large requests on every route, and answered 500 for a picture when the backend was down.
- The CI called a Storybook script that does not exist.
- The brand check failed when a deleted file was not committed yet.

**Decisions**
- Consent is enforced by Moduler, not by the adapters: a sink or tracker only states its purposes.
- The security policy is set by the proxy at run time, because its origins depend on the settings. `IMAGE_HOSTS` still needs a build.
- Deleting orders is opt-in, because it cannot be undone.
- Medusa 2.25.4 fixes `cron-parser` but came out today: the seven-day rule applies.

**Open**
- See `to-do.md`.

## 2026-12-24

**Done**
- `@moduler/medusa-plugin`, `@moduler/payment-paypal` and `@moduler/storefront-kit` complete, with tests; the five packages are at 1.0.0.
- `moduler-web-template`: store settings and content, both apps, browser tests, performance budgets, Dockerfiles, `compose.yaml` with its tools (`infra/`), GitHub Actions and Renovate.
- `scripts/publish-local.mjs` and `npm run registry` (Verdaccio in Docker) try the packages in a store before a release.
- `setupDittofeed` and `npm run emails` create the default emails and journeys in a store's Dittofeed.
- GitHub Actions here: checks, release with Changesets, documentation site (`npm run docs`, TypeDoc).
- Whole-application security review. Fixed: orders with a differently cased email were missed by an erasure, sent emails were kept forever, saved cards stayed at Stripe after an erasure, a registry token was visible to every CI step, and the images held outdated system packages.
- Guides written; architecture, database, backlog and diagrams updated to match the code.
- `securityHeaders` accepts `paymentOrigins`: without it, the browser blocked any payment provider other than Stripe and PayPal.

**Decisions**
- Order routing, sync, returns, renewals and payouts are services run by jobs and subscribers, not Medusa workflows. Medusa's cart completion is the only workflow extended, to write `order.placed` with the order.
- The browser only calls the storefront's `/api/store`, so that the cart id and the session stay in `HttpOnly` cookies.
- Customers and affiliates sign in by email link only; operators need a second factor.
- Subscriptions and one-click purchases hold the money, then capture it with the order.
- Campaign journeys are created stopped: the operator reviews the texts first.
- No `min-release-age` in `.npmrc`: it breaks `npm ci` when a locked package is younger. Renovate applies the seven days instead.
- `tar` is overridden to 8.x, because Medusa's dependency brings a vulnerable version.
- The template declares `@medusajs/utils`, because `@medusajs/settings` uses it without declaring it. Nothing in the template may bring Express 4 to the root, or Medusa's packages are duplicated: performance budgets use `lighthouse`, not `@lhci/cli`.
- Error reports to Sentry switch off its data collection, which is on by default.

## 2026-12-23

**Done**
- Workspace foundation: npm workspaces, shared TypeScript settings, ESLint, Prettier, brand check, ignore files.
- `@moduler/config`: store config schema (US-02), event schema with allow-listed properties (US-13), supplier port and status map (US-14).
- `@moduler/medusa-plugin`: `supply` module (US-17, US-18, US-19 rules and storage) and `commerce_events` module (US-10, US-13, US-41 storage), signed tokens, encryption and an HTTPS client that refuses private addresses.
- `@moduler/supplier-testkit`: contract suite and sandbox supplier (US-16).

**Decisions**
- The supplier port lives in `@moduler/config`, so that an adapter package does not depend on the plugin.
- `config`, `supplier-testkit` and `payment-paypal` are CommonJS, because Medusa compiles plugins to CommonJS; the storefront kit is ESM.
- The events module is registered as `commerce_events`, to stay apart from Medusa's event bus.
- `.agent/devlog.md` is versioned; the rest of `.agent/` stays ignored.
- The starter lives in the `moduler-web-template` repository instead of `apps/`.

**Open**
- Supplier registry, shipping quotes and fulfillment provider, then the order workflows and API routes.
- Installing packages on a Windows drive under WSL takes over ten minutes, against about 35 seconds on the Linux filesystem.
