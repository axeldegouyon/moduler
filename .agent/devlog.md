# Devlog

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

**Open**
- Stripe, PayPal, Meta, the private registry and GitHub Actions were never reached: no credentials were available. The backlog's status table lists what to try with real accounts.
- After the first release, run `npm install` in `moduler-web-template`: its lockfile has no checksum for the `@moduler` packages until then.
- Four moderate audit findings come through Medusa (`cron-parser`), and the backup image keeps those of restic's own dependencies: both wait for an upstream release.
- ClickHouse is not backed up, and the rate limiter counts per process.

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
