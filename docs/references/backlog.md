# Moduler v1 – Backlog

Status: draft. Design decisions are recorded in the stories that carry them (see [Design decisions](#design-decisions)); each is marked Validated or Proposed. Proposed decisions await validation together with the backlog.
Order: dependencies first, then priority.
Releases: **C1** = Moduler v1, ready for the first store's soft launch (end of February 2027) · **C2** = needed by the first store's public launch (April 2027) · **Later** = after launch.

## Objective (summary)

Moduler v1 lets us open a new EU store by writing only config, products, pages and views, and carries the first store's soft launch in France in March 2027. It ships as two versioned packages (a Medusa v2 plugin and a Next.js storefront kit) consumed by a thin store repo created from a starter. Payments: Stripe (cards, Apple Pay, Google Pay, buy-now-pay-later) and PayPal, through pluggable providers. Coupons on Medusa promotions. Affiliates by code and consent-gated links. One event pipeline to Dittofeed and Meta, plus Umami in the browser. Suppliers connect only by API (official or integrated by us), behind a swappable port, with a manual queue as fallback. Conversion building blocks (product page, bundles, trust and delivery information, email capture) and unit-economics reporting follow the team's e-commerce and website playbooks. Shipping methods, rates and order stages are supplier-neutral: changing supplier means writing a new adapter, never touching checkout, the status page or the workflows. Full statement: the project overview (`.claude/overview.md`).

## Story index

| ID | Story | Priority | Release | Depends on |
|---|---|---|---|---|
| US-01 | Moduler packages, starter and brand-neutral CI | Must | C1 | – |
| US-02 | Store configuration contract | Must | C1 | US-01 |
| US-03 | Security baseline | Must | C1 | US-01 |
| US-04 | Observability and error handling | Must | C1 | US-01 |
| US-05 | Regions, tax, currency and locales | Must | C1 | US-02 |
| US-06 | Catalog seeding, import and bundles | Must | C1 | US-05 |
| US-07 | Product safety information and approved claims | Must | C1 | US-06 |
| US-08 | Storefront kit: data layer, SEO and price display | Must | C1 | US-05, US-06 |
| US-09 | MDX pages and required legal pages | Must | C1 | US-01 |
| US-10 | Consent management | Must | C1 | US-08 |
| US-11 | Cart and guest checkout | Must | C1 | US-05, US-08 |
| US-12 | Payments: Stripe and PayPal, open to other providers | Must | C1 | US-11 |
| US-13 | Commerce event schema and outbox pipeline | Must | C1 | US-01, US-10 |
| US-14 | Supplier port and adapter registry | Must | C1 | US-02 |
| US-15 | Manual fallback queue | Must | C1 | US-14 |
| US-16 | Supplier contract suite and sandbox adapter | Must | C1 | US-14 |
| US-17 | Order routing workflow | Must | C1 | US-12, US-14, US-15 |
| US-18 | Order status sync, timeline page and tracking | Must | C1 | US-17 |
| US-19 | Cancellation before dispatch and returns | Must | C1 | US-17, US-12 |
| US-20 | Coupon codes | Must | C1 | US-11 |
| US-21 | Affiliates and creator codes | Must | C1 | US-20 |
| US-22 | Affiliate links with consent-aware attribution | Must | C1 | US-21, US-10 |
| US-23 | Commission ledger and monthly report | Should | C1 | US-21, US-19 |
| US-24 | Dittofeed profile and event sync | Must | C1 | US-13 |
| US-25 | Transactional emails | Must | C1 | US-24, US-18 |
| US-26 | Lifecycle automation kit (cart, review ask, win-back) | Must | C1 | US-24, US-20 |
| US-27 | Umami cookieless analytics | Must | C1 | US-08 |
| US-28 | Umami funnels, revenue and replays (replays after consent) | Should | C1 | US-27, US-10 |
| US-29 | Verified reviews | Should | C1 | US-18, US-25 |
| US-30 | GDPR rights and retention jobs | Must | C1 | US-24, US-13 |
| US-31 | Supplier catalog mapping, stock and cost | Should | C1 | US-14, US-06 |
| US-32 | Optional customer account | Should | C1 | US-11 |
| US-33 | Meta Pixel and Conversions API | Must | C2 | US-13, US-10 |
| US-34 | Second market in a store (e.g. Belgium) | Should | C2 | US-05, US-12 |
| US-35 | Further API supplier adapters | Could | Later | US-16 |
| US-36 | Affiliate portal and payouts | Won't (v1) | Later | US-23 |
| US-37 | Support assistant | Won't (v1) | Later | US-18, US-07 |
| US-38 | Subscriptions and refills | Won't (v1) | Later | US-12 |
| US-39 | Headless CMS for pages | Won't (v1) | Later | US-09 |
| US-40 | WooCommerce-compatible facade for Woo-only suppliers (proposed) | Could | Gated by spike | US-14 |
| US-42 | Supplier shipping methods and rates at checkout | Must | C1 | US-11, US-14 |
| US-43 | Conversion components in the storefront kit | Must | C1 | US-08, US-29, US-42 |
| US-44 | Unit economics and daily P&L report | Should | C2 | US-31, US-42 |
| US-45 | Online withdrawal function | Must | C1 | US-18, US-19, US-25 |
| US-46 | Saved cards and one-click buy | Should | C2 | US-12, US-32 |
| US-47 | Admin interface: Medusa screens and Moduler extensions | Must | C1 | US-03 |
| US-48 | Outgoing webhooks for CRMs and other tools | Should | C2 | US-13, US-10 |


## Design decisions

Decisions that shape Moduler live in the stories below. Store-specific decisions belong to each store's own docs.

| Decision | Status | Carried by |
| --- | --- | --- |
| Moduler ships as versioned packages (`@moduler/medusa-plugin`, `@moduler/storefront-kit`) plus a starter store repo | Validated | US-01 |
| Moduler is built on Medusa's extension points and never forks Medusa core; upstream contributions only for bugs, generic hooks and standalone packages | Validated | US-01, contributing-upstream policy (`.claude/contributing-upstream.md`) |
| One isolated stack per store: own backend, database, Stripe account and Dittofeed workspace | Proposed | US-01 |
| Stripe and a direct PayPal provider behind Medusa's payment provider interface; any other provider is a package plus config | Proposed | US-12 |
| Suppliers connect only through API adapters behind one port; a manual queue is the fallback when an API call fails | Proposed | US-14, US-15 |
| Affiliate codes always attribute; affiliate links attribute only with marketing consent | Proposed | US-22 |
| Store pages are MDX files in the store repo | Proposed | US-09 |
| One server-side event pipeline fanned out by consent; Umami in the browser | Proposed | US-13, US-27 |
| Dittofeed and Umami are self-hosted next to each store's stack | Proposed | US-24, US-27 |
| Withdrawal is an online two-step function open to guests, reusing cancellation and returns | Proposed | US-45 |
| Saved cards are opt-in, stored only at Stripe, and used only when the customer clicks; charging without a click belongs to subscriptions | Proposed | US-46, US-38 |
| The admin is Medusa's own dashboard, extended with Moduler's widgets and pages; no separate back office | Proposed | US-47 |
| Any CRM or automation tool connects through signed outgoing webhooks fed by the same event pipeline; Dittofeed stays the built-in marketing tool | Proposed | US-48 |
| Lifecycle delays (abandoned cart, review request, repurchase, inactivity) are store settings with Moduler defaults | Proposed | US-26 |
| Moduler includes what every EU store needs beyond the original list: guest checkout, transactional emails, consent, GDPR rights, returns, product safety info, reviews, supplier-neutral shipping and status, conversion components, unit-economics report | Proposed | Scope of this backlog |

---

## Foundation

### US-01 Moduler packages, starter and brand-neutral CI
As a store developer, I want Moduler as two versioned packages plus a starter store, so that opening a store means config and content, and upgrading means a version bump.
Acceptance criteria:
- Given the Moduler monorepo, when a release is tagged, then `@moduler/medusa-plugin` and `@moduler/storefront-kit` are published to a private npm registry with a semantic version and changelog.
- Given the starter, when a developer creates a store from it, adds config and seed data and runs it, then a paid test order (Stripe test mode) completes in under one working day with no change inside Moduler packages.
- Given the starter storefront, then its views form a complete, neutral default theme (home, category, product, bundle landing, cart, checkout, order confirmation, order status, account, withdrawal, legal pages) built only from kit components and one design-tokens file (colours, type, spacing, radius), meeting WCAG 2.2 AA and the US-08 performance budget, so that a new store starts by replacing tokens, copy and images rather than writing views from scratch.
- Given any change to Moduler packages, when CI runs, then a brand-neutrality check fails the build on any store name, domain, colour or copy listed in a deny-list, and lint, type check, unit and contract tests pass.
Technical notes: monorepo with `packages/medusa-plugin`, `packages/storefront-kit`, `apps/starter-backend`, `apps/starter-storefront`; Changesets for versions; Medusa plugin build (`.medusa/server`); store repos pin versions and use Renovate to propose upgrades. Deployment: one Docker Compose stack per store (Medusa, storefront, Postgres, Redis, Dittofeed lite, Umami) behind a reverse proxy with TLS; nightly off-server Postgres and ClickHouse backups with a monthly restore test; uptime alerts.
Decisions: versioned packages plus a starter (validated); no fork of Medusa core (validated); one isolated stack per store (proposed): brands stay isolated in customers, GDPR controller, admin and payouts.
Security/privacy: no secrets in any repo; only `.env.example` committed; registry token scoped read-only in store CI.
Priority: Must. Depends on: –.

### US-02 Store configuration contract
As a store developer, I want one typed config file per store, validated at boot, so that a wrong or missing setting fails fast instead of failing at checkout.
Acceptance criteria:
- Given a store config with a missing required value (store name, default region, Stripe key, supplier adapter), when the backend or storefront boots, then it stops with a message naming the missing key.
- Given config, then it holds store identity (name, domain, support email, legal entity), regions, currencies, locales, free-shipping threshold, enabled payment methods, supplier adapters, analytics keys and feature flags (e.g. `metaCapi`, `reviews`).
Technical notes: schema validated with Zod; secrets read from environment, never from the config file; the plugin and kit read config, never hard-code store values.
Security/privacy: config file contains no secrets; secret names only.
Priority: Must. Depends on: US-01.

### US-03 Security baseline
As an operator, I want every store hardened by default, so that customer data and the admin stay protected.
Acceptance criteria:
- Given the admin, then it is reachable only over HTTPS, and every admin user signs in with a strong password and a second factor (TOTP from Medusa's Auth Module, with recovery codes); an admin user without a second factor cannot reach any admin screen.
- Given more than N requests per minute from one IP on login, checkout, coupon, review, tracking or affiliate-link endpoints, then requests are throttled with a neutral error.
- Given a dependency with a known critical vulnerability, when CI runs, then the build fails.
Technical notes: rate limiter middleware, CSP and security headers in the kit, CORS limited to the store origin, bot protection on public forms.
Security/privacy: least-privilege DB user per service; errors never leak stack traces or internal ids.
Priority: Must. Depends on: US-01.

### US-04 Observability and error handling
As an operator, I want structured logs, error tracking and alerts, so that a failed payment, supplier order or event delivery is noticed within minutes.
Acceptance criteria:
- Given a supplier order or outbox event that fails its last retry, then the operator is alerted with the order number.
- Given any log line, then it contains no email, phone, address or payment data.
Technical notes: JSON logs with correlation id per cart/order, error tracker, uptime checks on storefront, API and webhooks.
Security/privacy: PII scrubbing in the logger; log retention 30 days.
Priority: Must. Depends on: US-01.

### US-05 Regions, tax, currency and locales
As a shopper, I want prices in my currency with VAT included, in my language, so that I know exactly what I pay.
Acceptance criteria:
- Given a region in config, then prices show in its currency, VAT included, and the UI uses the store's default locale with others available.
- Given a cart shipped to a country, then that country's VAT is applied per product (OSS-ready).
Technical notes: Medusa regions and tax regions seeded from config; i18n in the kit; translation files live in the store repo.
Security/privacy: none specific.
Priority: Must. Depends on: US-02.

## Catalog and storefront

### US-06 Catalog seeding, import and bundles
As a store developer, I want to load products, variants, prices, categories and bundles from a seed file, so that a store's catalog is versioned and reproducible.
Acceptance criteria:
- Given a seed file (JSON or CSV), when the import runs twice, then the catalog is identical (idempotent by handle and SKU).
- Given a bundle, then it lists component variants and quantities, its price is set explicitly, and stock is reserved for each component.
- Given quantity price tiers in the seed (e.g. 1, 2, 3+), then they are stored as Medusa prices with minimum quantities and the cart applies them without a coupon ("buy more, save more").
- Given product attributes defined by the store (e.g. a cosmetics store's ingredient list), then they are stored as typed product attributes without a Moduler code change.
Technical notes: Medusa products, variants, categories, inventory kits for bundles; store-defined attribute definitions in seed data.
Security/privacy: none specific.
Priority: Must. Depends on: US-05.

### US-07 Product safety information and approved claims
As an operator, I want each product to carry its GPSR information and evidence-backed claims, so that no listing breaks EU product-safety or advertising rules.
Acceptance criteria:
- Given a product missing manufacturer name and address, EU responsible person (when the maker is outside the EU), identifier or warnings, when the operator publishes it, then publishing is blocked with the list of missing fields.
- Given a claim without an evidence reference, then it cannot be approved; only approved claims are exposed to the storefront.
Technical notes: `product_safety_info` and `approved_claim` in the plugin; admin widget; category-specific fields stay store attributes (US-06).
Security/privacy: operator-only edits; who approved each claim is recorded.
Priority: Must. Depends on: US-06.

### US-08 Storefront kit: data layer, SEO and price display
As a store developer, I want typed data hooks and server helpers for catalog, cart, checkout and account, so that store views contain presentation only.
Acceptance criteria:
- Given a view, then it gets data only through kit helpers; no view calls the Medusa API directly.
- Given a discounted price, then the kit exposes the lowest price of the previous 30 days for display (Omnibus).
- Given a build, then sitemap, robots, canonical URLs and structured data (Product with price, availability and review rating; BreadcrumbList; FAQ where a page has one) are generated from catalog data.
- Given the starter views on 4G mobile, then home, product and checkout pages meet LCP < 2.3 s, CLS < 0.1 and INP < 200 ms; CI fails the build when a Lighthouse budget (including total third-party script weight) is exceeded.
Technical notes: Next.js server components, Medusa JS SDK, revalidation on product events, unstyled primitives (cart drawer, price, variant picker) that store views wrap.
Security/privacy: output encoding of all catalog text; no third-party script before consent except Umami.
Priority: Must. Depends on: US-05, US-06.

### US-09 MDX pages and required legal pages
As a store developer, I want pages as MDX files in the store repo, so that content ships with the views and needs no CMS.
Acceptance criteria:
- Given the store repo, when it builds, then the build fails unless Terms, Privacy, Shipping, Returns, Legal notice, Contact and Cookie policy pages exist for every locale.
- Given an MDX page, then it may embed approved kit components (product grid, product card, bundle offer, FAQ, email capture, contact form) and nothing executable beyond them.
- Given a guide or landing page (guide, comparison, listicle, advertorial), then its front matter names a category and related products; the kit renders breadcrumbs and the related-product links with descriptive anchors, and lists the page in the sitemap.
- Given two pages declaring the same main keyword in front matter, then the build warns (one query, one page).
Technical notes: MDX renderer in the kit; page front-matter for SEO; footer links generated from the page list.
Decision (proposed): pages are MDX in the store repo, versioned with the views; a headless CMS (US-39) only when non-developers edit pages weekly.
Security/privacy: no raw HTML injection from MDX; contact form rate-limited.
Priority: Must. Depends on: US-01.

### US-10 Consent management
As a visitor, I want to refuse tracking as easily as I accept it, so that my privacy choice is respected.
Acceptance criteria:
- Given the banner, then "Refuse" is as visible as "Accept", purposes are `analytics`, `marketing`, and nothing but Umami loads before a choice.
- Given a choice, then a `consent_record` is stored with purpose, policy version and pseudonymous id, and the choice is asked again after 6 months.
- Given the server receives an event, then it can check consent for the visitor or customer before any consent-gated sink sends it.
Technical notes: banner and `ConsentManager` in the kit; consent API in the plugin used by `ConsentGuardSink` (US-13).
Security/privacy: ePrivacy/GDPR; CNIL rules for France; consent proof retained 5 years (to confirm with counsel).
Priority: Must. Depends on: US-08.

## Checkout and payments

### US-11 Cart and guest checkout
As a shopper, I want to check out as a guest in a few taps, so that I am not forced to create an account.
Acceptance criteria:
- Given a cart, when checking out, then no account is required.
- Given a cart over the store's free-shipping threshold, then shipping is free.
- Given a successful payment, then exactly one order is created even if the shopper refreshes or the webhook arrives twice.
Technical notes: Medusa cart and checkout workflows; shipping options from config; address validation.
Security/privacy: cart cookie is strictly necessary and carries only the cart id.
Priority: Must. Depends on: US-05, US-08.

### US-12 Payments: Stripe and PayPal, open to other providers
As a shopper, I want to pay by card, Apple Pay, Google Pay, PayPal or buy-now-pay-later, so that I use the method I trust.
Acceptance criteria:
- Given the checkout, then the Stripe Payment Element shows the methods enabled in the store's Stripe payment method configuration (cards, Apple Pay, Google Pay, Link and, above the store's configured cart value, a buy-now-pay-later method such as Klarna), and a PayPal button from Moduler's own PayPal provider sits next to it.
- Given PayPal, then the shopper approves in PayPal's window; the order is created on PayPal (Orders v2 API), captured once our order is completed, and PayPal Pay Later appears where PayPal offers it.
- Given the checkout page on mobile, then accepted payment methods are visible above the fold.
- Given a payment confirmed by either provider (webhook or capture response), then the payment is captured and the order completed exactly once; given a failed or cancelled payment, then the cart stays open.
- Given a refund from the admin, then it goes back through the provider that took the payment (Stripe or PayPal), fully or partially.
- Given a store that needs another provider (for example Mollie or Adyen), then it is added as a Medusa payment provider package and enabled per region in the store config, with no change to checkout, orders, refunds or events; the kit renders it through a payment-method renderer registered by that provider.
Technical notes: official Medusa Stripe provider with automatic payment methods and `paymentMethodConfiguration`; `@moduler/payment-paypal`, a Medusa payment module provider on PayPal's REST Orders v2 API (create, authorize, capture, refund, webhooks), with PayPal's JS SDK buttons in the kit; providers enabled per region from `StoreConfig.payments`; one webhook route per provider; 3-D Secure by Stripe.
Decision (proposed): Stripe and a direct PayPal provider, both behind Medusa's payment provider interface. Medusa has no official PayPal provider; Moduler builds its own rather than depend on a community package, and may publish it under the upstream policy.
Security/privacy: card data never touches our servers (Stripe Elements, PayPal window); webhook signatures verified (Stripe signature, PayPal webhook verification); provider secrets only in the backend environment.
Priority: Must. Depends on: US-11.

## Event pipeline

### US-13 Commerce event schema and outbox pipeline
As the platform, I want every commerce event written once to an outbox and fanned out to sinks, so that CRM and analytics get the same facts, exactly once, and only with consent.
Acceptance criteria:
- Given a domain event (`product.viewed`, `cart.updated`, `checkout.started`, `order.placed`, `order.stage_changed`, `order.shipped`, `order.delivered`, `order.refunded`, `review.requested`, `affiliate.attributed`), then one outbox row is written in the same transaction with a unique `event_id`.
- Given a sink fails, then delivery retries with backoff and never duplicates (sinks receive `event_id`).
- Given no consent for a purpose, then sinks of that purpose (Meta) receive nothing; Dittofeed receives events only for profiles with an email.
- Given an event, then its properties contain no free-text PII; customer ids are pseudonymous outside Dittofeed.
- Given a release of Moduler or a store, then an automated test purchase on staging asserts that `product.viewed`, add to cart, `checkout.started` and `order.placed` reach the outbox, Umami and Meta's test events (tracking is checked after every theme or app change).
Technical notes: `EventOutbox` table, `EventDispatcherJob`, `AnalyticsSink` port, `ConsentGuardSink` decorator; browser events from the kit's `track()` post to a store API route and join the same pipeline.
Decision (proposed): one event schema, emitted once, fanned out by consent; Medusa's event bus is not transactional, hence the outbox.
Security/privacy: event schema versioned; allow-listed properties per event.
Priority: Must. Depends on: US-01, US-10.

## Supply

### US-14 Supplier port and adapter registry
As the platform, I want every supplier behind one `SupplierGateway` interface chosen per supplier from config, so that changing supplier is a new adapter, not a rewrite.
Acceptance criteria:
- Given two adapters, when the same contract test suite runs on both, then both pass.
- Given a supplier record with `adapter_key = manual`, when an order is routed, then the manual adapter is used without code change.
- Given an adapter lacking a capability (cancel, returns, tracking), then `capabilities()` says so and the workflow falls back to the manual queue.
- Given any adapter, then it translates its own order statuses into Moduler's fulfilment stages (RECEIVED, PREPARING, SHIPPED, DELIVERED, CANCELLED) or a HOLD, through a status map shipped with the adapter; Moduler never reads a supplier status string.
- Given any adapter, then it returns its shipping methods and rate table in Moduler's format (method code, countries, weight bands in grams, cost, currency, handling and transit days).
Technical notes: only suppliers with an order API are integrated; port methods placeOrder, cancelOrder, getOrderSnapshot, createReturn, fetchCatalog, listShippingMethods, fetchShippingRates, capabilities; `SupplierGatewayRegistry` factory; a Medusa fulfillment module provider exposes the shipping methods and prices (US-42) and delegates fulfilment to the routing workflow.
Decision (proposed): only suppliers with an order API (official or integrated by us) are supported; each is one adapter package implementing this port, with order calls, a rate table and a status map. The manual queue (US-15) is only the fallback.
Security/privacy: supplier credentials per supplier in the secret store; adapters receive only fulfilment fields.
Priority: Must. Depends on: US-02.

### US-15 Manual fallback queue
As an operator, I want a queue in the admin of orders whose API hand-off failed, so that no paid order is stuck when a supplier API is down.
Acceptance criteria:
- Given an order that failed its API hand-off 3 times, then the queue lists items, supplier SKUs and the shipping address to place it by hand in the supplier's portal.
- Given the operator enters the supplier reference, then the supplier order moves to SUBMITTED; given a tracking number, then a shipment is created and the customer notified.
- Given an order still PENDING after 12 hours, then the operator is alerted.
Technical notes: admin route and widget; same state machine as automated adapters.
Security/privacy: admin only; address shown only for orders in the queue.
Priority: Must. Depends on: US-14.

### US-16 Supplier contract suite and sandbox adapter
As a store developer, I want a contract test suite for the supplier port and a sandbox supplier that implements it end to end, so that the port is proven before any real supplier exists and each store's supplier adapter is written against a fixed contract.
Acceptance criteria:
- Given the contract suite, then any adapter is checked for: idempotent order placement (retry never duplicates), order snapshots mapped to fulfilment stages or HOLD, an unknown supplier status mapped to HOLD, shipping methods and weight-band rates in Moduler's format, cancel and return capabilities declared, and callback verification.
- Given the sandbox adapter, then it simulates a supplier API: accepts orders, advances them through configurable statuses on a schedule, sends signed callbacks, exposes a rate table and fails on demand, so that routing, status sync, the status page and checkout shipping run end to end in the starter and in CI.
- Given recorded fixtures from a real supplier (requests and responses), then the suite can replay them against that supplier's adapter.
Technical notes: package `@moduler/supplier-testkit` (contract suite + sandbox adapter); the starter store uses the sandbox adapter by default. Real supplier adapters are separate packages built in each store's project.
Security/privacy: sandbox uses generated data only; fixtures must be stripped of personal data.
Priority: Must. Depends on: US-14.

### US-17 Order routing workflow
As the platform, I want each paid order split by supplier and sent through the gateway, so that fulfilment starts without a human copying data.
Acceptance criteria:
- Given a captured payment, then one `supplier_order` per supplier is created with status PENDING and a unique idempotency key.
- Given the hand-off status (PENDING→SUBMITTED, PENDING→IN_MANUAL_QUEUE, any→CANCELLED by rule), then any other transition is rejected.
- Given a supplier order is accepted, then its fulfilment stage starts at RECEIVED; the stage only moves forward (RECEIVED→PREPARING→SHIPPED→DELIVERED, or CANCELLED before SHIPPED), and HOLD is a flag beside the stage, never a stage the customer sees.
- Given an order split across several suppliers, then the order's stage is the least advanced of its supplier orders.
- Given 3 failed attempts, then the order falls back to the manual queue and the operator is alerted.
Technical notes: Medusa workflow with compensation; variant-to-supplier mapping with priority.
Security/privacy: full payloads never logged.
Priority: Must. Depends on: US-12, US-14, US-15.

### US-18 Order status sync, timeline page and tracking
As a customer, I want a page showing where my order is (received, being prepared, shipped, delivered) with dates and tracking, so that I don't need to contact support.
Acceptance criteria:
- Given a supplier snapshot (callback, poll every 2 hours for orders not yet delivered, or operator entry), then the adapter's stage is applied, an `order_stage_event` is stored with its date and source, and `order.stage_changed` is emitted (plus `order.shipped` or `order.delivered`) within 1 hour.
- Given a stage that would move backwards, or the same snapshot twice, then nothing changes.
- Given the status page opened from an email link (signed token, 90 days) or by order number + email, then it shows the four-step timeline with the date each step was reached, the estimated delivery window (US-42, replaced by the supplier's planned date once known), carrier and tracking links; otherwise a neutral message.
- Given a HOLD, then the customer still sees the last stage and the operator is alerted with the supplier's message.
- Given a store, then step labels, wording and styling come from its views and locale files; Moduler ships neutral defaults and the stage codes only.
Technical notes: `OrderStatusSyncWorkflow`, `WebhookVerifier`, `inbound_webhook` inbox; `OrderStatusPage` in the storefront kit renders an `OrderStatusView` from the store API.
Security/privacy: signed links (HMAC, expiry), no order enumeration, rate-limited lookup; page shows first name and city only, never the full address.
Priority: Must. Depends on: US-17.

### US-19 Cancellation before dispatch and returns
As a customer, I want to cancel before shipping or return within 14 days, so that buying feels safe.
Acceptance criteria:
- Given an order not yet SHIPPED, when the operator cancels it, then the supplier order is cancelled (or flagged in the queue) and the payment refunded.
- Given a delivered order within the store's return window (default 14 days), then a return request is created, the supplier return initiated or queued, and the refund issued on receipt.
- Given a refund, then `order.refunded` is emitted and any affiliate commission on the refunded amount is reversed.
- Given an online withdrawal statement (US-45), then it starts the cancellation (not yet SHIPPED) or the return (SHIPPED or DELIVERED) above.
Technical notes: Medusa returns and refunds; `SupplierGateway.createReturn` with manual fallback.
Security/privacy: refund only to the original payment method.
Priority: Must. Depends on: US-17, US-12.

## Promotions and affiliates

### US-20 Coupon codes
As an operator, I want percentage, fixed-amount and free-shipping codes with limits, so that I can run offers and automated incentives.
Acceptance criteria:
- Given a code with a usage limit, start and end dates or a minimum cart value, then it applies only within those limits, with a clear reason when refused.
- Given an automation (US-26), when it requests a single-use code from a template promotion, then a unique code is issued, valid for N days, bound to the profile's email.
- Given the store's stacking rule (default: one code per order), then a second code replaces or is refused.
Technical notes: Medusa promotion module and campaigns; `CouponIssuer` service for single-use codes; admin list of issued codes.
Security/privacy: code validation rate-limited (no brute force); codes are not personal data unless bound to an email.
Priority: Must. Depends on: US-11.

### US-21 Affiliates and creator codes
As an operator, I want to register affiliates, each with a personal code and commission rate, so that creators bring sales we can credit.
Acceptance criteria:
- Given an affiliate, then it has a unique handle, one or more promotion codes, a commission rate (default from config) and a status.
- Given an order using an affiliate's code, then the order is attributed to that affiliate with source `code`.
- Given an affiliate's own email on the order, then no commission is earned (self-referral).
Technical notes: `affiliate` module linked to Medusa promotions and orders via module links.
Security/privacy: affiliate stores handle, contact email and rate only; no bank data in v1.
Priority: Must. Depends on: US-20.

### US-22 Affiliate links with consent-aware attribution
As an affiliate, I want a share link that credits me, so that followers who click and buy count as mine.
Acceptance criteria:
- Given a visit on `/r/{handle}` or `?ref={handle}`, when the visitor has accepted marketing cookies, then a first-party attribution cookie is set for the store's window (default 30 days) and the order is attributed with source `link`.
- Given no marketing consent, then no attribution cookie is set and the page shows the affiliate's code, which the shopper can apply in one tap.
- Given both a link and a different code on one order, then the code wins (explicit action beats a passive click).
Technical notes: route handler in the kit; attribution stored on the cart at checkout; last-click within the window.
Decision (proposed): codes always attribute; links attribute only with marketing consent, because affiliation trackers are not exempt from consent under French CNIL rules; without consent the link shows the creator's code.
Security/privacy: CNIL: trackers used to bill affiliation require consent; no server-side fingerprinting after a refusal.
Priority: Must. Depends on: US-21, US-10.

### US-23 Commission ledger and monthly report
As an operator, I want commissions computed per order and approved after the return window, so that we pay creators the right amount once.
Acceptance criteria:
- Given an attributed order, then a commission entry is created PENDING on the net amount (after discounts, excluding VAT and shipping).
- Given the return window has passed without a refund, then the entry becomes APPROVED; given a refund, then it is reduced or VOIDED.
- Given the monthly report, then approved commissions per affiliate are listed and exportable as CSV; marking them PAID stores the date and reference.
Technical notes: `commission_entry` table, scheduled approval job, admin page.
Security/privacy: payouts happen outside the system in v1.
Priority: Should. Depends on: US-21, US-19.

## CRM and automation

### US-24 Dittofeed profile and event sync
As the marketing system, I want customer profiles and commerce events in Dittofeed, so that journeys trigger on real behaviour.
Acceptance criteria:
- Given an email captured (checkout, newsletter form, account), then `identify` creates or updates the profile with locale, marketing opt-in and store id.
- Given events from the outbox, then each reaches Dittofeed once, keyed by `event_id`.
- Given an unsubscribe in Dittofeed or an opt-out on the store, then both sides agree within 1 hour.
Technical notes: `DittofeedSink` (implements `AnalyticsSink`) and `MarketingGateway` port; one Dittofeed workspace per store; write key per store in env.
Decision (proposed): Dittofeed self-hosted (lite stack: Postgres + ClickHouse) in each store's stack, or one instance serving several stores through workspaces.
Security/privacy: DPA with Dittofeed; minimal traits; no payment data.
Priority: Must. Depends on: US-13.

### US-25 Transactional emails
As a customer, I want order confirmation, shipping, delivery and refund emails, so that I always know where my order stands.
Acceptance criteria:
- Given an order placed, entering PREPARING, shipped, delivered or refunded, then the matching email (with the status page link) is sent within 5 minutes in the customer's locale, whether or not they opted in to marketing.
- Given templates, then they live in the store's Dittofeed workspace; Moduler ships neutral defaults.
Technical notes: Medusa notification module provider calling Dittofeed transactional messages; email provider (e.g. Amazon SES or Resend, EU region) configured in Dittofeed.
Security/privacy: SPF, DKIM and DMARC on the store domain; no marketing content in transactional emails.
Priority: Must. Depends on: US-24, US-18.

### US-26 Lifecycle automation kit
As an operator, I want the events and incentives that common journeys need, so that each store only writes its email copy.
Acceptance criteria:
- Given a cart with an email and no order, then `cart.abandoned` is emitted at 1 hour, 24 hours and 72 hours (step 1, 2, 3: reminder, proof, offer), the third with a single-use code from US-20; `cart.lost` is emitted after 7 days.
- Given an identified visitor who viewed a product with marketing consent and added nothing to cart within 24 hours, then `product.browse_abandoned` is emitted once per product per 14 days.
- Given an order, then a post-purchase sequence is emitted: `order.delivered` (how to use), `review.requested` after the store's delay (default 14 days, signed review link with photo upload), and `order.cross_sell_due` after the store's repurchase delay with the products bought.
- Given no purchase for the store's inactivity window (default 30 days; each store may set its own, e.g. to match how long its products last), then `customer.inactive` is emitted once per window; a second event after 7 more days carries a single-use code.
- Given a marketing contact with no open or click for 90 days, then it is suppressed from campaigns (deliverability) and a `contact.suppressed` event is logged.
- Given a purchase, then every pending cart-recovery journey for that cart stops.
- Given Moduler, then journey definitions for these flows are documented as templates to recreate in each store's Dittofeed workspace.
Technical notes: scheduled jobs in the plugin; resume link restores the cart; Dittofeed journeys per store.
Security/privacy: marketing journeys only for opted-in profiles; one-click unsubscribe.
Priority: Must. Depends on: US-24, US-20.

## Analytics

### US-27 Umami cookieless analytics
As an operator, I want traffic, sources and funnel steps for every visitor, so that I measure the whole funnel without a cookie.
Acceptance criteria:
- Given any page, then a pageview with UTM source is recorded, with no cookie or local storage.
- Given `add_to_cart`, `checkout_start` and `purchase`, then each appears in Umami with at most 2 properties.
Technical notes: Umami self-hosted; website id per store in config.
Decision (proposed): Umami 3.x for web analytics: cookieless measurement plus funnels, journeys, revenue, attribution and consent-gated replays in one tool.
Security/privacy: no PII in properties.
Priority: Must. Depends on: US-08.

### US-28 Umami funnels, revenue and replays
As an operator, I want funnels, journeys, revenue and attribution reports, plus session replays when the visitor allows it, so that I can fix the funnel without a second analytics tool.
Acceptance criteria:
- Given the purchase funnel (product view, add to cart, checkout start, purchase), then Umami's funnel and journey reports show drop-off per step and per UTM source.
- Given `purchase` events with order value, then Umami's revenue and attribution reports show revenue per source, with no order id or personal data.
- Given analytics consent, then session replay records with every input masked; without consent it never loads.
Technical notes: Umami 3.x self-hosted (funnels, journeys, retention, revenue, attribution and replays); one website id per store.
Security/privacy: replay is beyond the audience-measurement exemption, so it is consent-gated; input masking at the strictest level.
Priority: Should. Depends on: US-27, US-10.

## Trust and privacy

### US-29 Verified reviews
As a customer, I want to review a product I received, so that other shoppers see real opinions.
Acceptance criteria:
- Given a delivered order, then a single-use review link valid 30 days is issued per order.
- Given a submission without a valid link, then it is rejected.
- Given a review, then it may carry up to 3 photos; images are re-encoded with metadata (EXIF, GPS) stripped and published only after moderation.
- Given a review, then it is published after moderation with publish consent and labelled "verified buyer"; ratings feed product structured data; the display API returns photo reviews first.
Technical notes: `ReviewService`, `review_invite`, `review` in the plugin; kit components for display.
Security/privacy: token hashed at rest; display name only; removable on request; no fake or incentivised reviews.
Priority: Should. Depends on: US-18, US-25.

### US-30 GDPR rights and retention jobs
As a customer, I want to export or erase my data, so that I stay in control.
Acceptance criteria:
- Given a request confirmed by an email link, then an export is delivered within 30 days (target 48 hours).
- Given an erasure, then personal data is anonymised in Medusa, Dittofeed, Umami sessions and the outbox, except invoice data under legal retention.
- Given the nightly job, then expired consent-free data (outbox rows after 30 days, review invites, webhooks) is purged.
Technical notes: `PrivacyService`; retention rules from the data model; erase calls on each sink.
Security/privacy: identity verified before any export or erasure; actions logged without PII.
Priority: Must. Depends on: US-24, US-13.

### US-31 Supplier catalog mapping, stock and cost
As an operator, I want supplier SKUs mapped to our variants with stock and cost, so that we don't sell what can't ship or below margin.
Acceptance criteria:
- Given an adapter that can fetch its catalog, then stock and cost sync on a schedule; otherwise the operator edits them or imports a CSV.
- Given stock at 0, then the variant shows out of stock within one sync cycle.
- Given a cost change that breaks the configured margin floor, then the operator is alerted and prices are not changed automatically.
Technical notes: `supplier_product` with priority for backup suppliers; `CatalogSyncJob`.
Security/privacy: none specific.
Priority: Should. Depends on: US-14, US-06.

### US-32 Optional customer account
As a returning customer, I want an optional account with order history and reorder, so that buying again takes seconds.
Acceptance criteria:
- Given a guest order, then the customer can create an account later and see past orders linked to the same verified email.
Technical notes: Medusa customer auth (email and password, or magic link). Saved cards and one-click buying build on the account (US-46).
Security/privacy: no account enumeration on sign-up or reset.
Priority: Should. Depends on: US-11.

## Public launch and later

### US-33 Meta Pixel and Conversions API
As an operator, I want Meta to receive purchases from the server as well as the browser, so that ad optimisation works despite blockers.
Acceptance criteria:
- Given marketing consent, then the Pixel fires `ViewContent`, `AddToCart`, `InitiateCheckout`, `Purchase` with an `event_id`, and CAPI sends the same events with the same `event_id`.
- Given no consent, then neither Pixel nor CAPI sends anything.
- Given the store flag `metaCapi = false`, then nothing loads.
Technical notes: `MetaCapiSink` behind `ConsentGuardSink`; hashed email and phone per Meta spec.
Security/privacy: access token in env; category-sensitive data (e.g. health or skin answers a store collects) never sent.
Priority: Must. Depends on: US-13, US-10.

### US-34 Second market in a store
As a shopper in a second country, I want local VAT, language and payment methods, so that I buy like a local.
Acceptance criteria: given a new region in config, then VAT, currency, locale and local methods (e.g. Bancontact) work with no code change.
Priority: Should. Depends on: US-05, US-12.

### US-35 Further API supplier adapters
As the platform, I want more supplier adapters as separate packages, so that a backup supplier or a second store's supplier plugs in without a Moduler release.
Acceptance criteria: passes the US-14 contract suite; installed as its own package; switching a supplier's `adapter_key` needs no Moduler release.
Priority: Could. Depends on: US-14, US-16.

### US-36 Affiliate portal and payouts
Self-service dashboard for affiliates and automated payouts. Priority: Won't (v1). Depends on: US-23.

### US-37 Support assistant
LLM assistant over orders and approved claims, read-only first. Priority: Won't (v1). Depends on: US-18, US-07.

### US-38 Subscriptions and refills
Priority: Won't (v1). Depends on: US-12.

### US-39 Headless CMS for pages
Priority: Won't (v1). Depends on: US-09.

### US-40 WooCommerce-compatible facade for Woo-only suppliers (proposed, not yet in scope)
As the platform, I want Medusa to answer the WooCommerce REST API and send WooCommerce-format webhooks, so that suppliers that only integrate with WooCommerce can pull our orders.
Acceptance criteria:
- Given a 3-day spike on a throwaway local WooCommerce connected to a supplier test account, then every REST call and webhook topic the supplier uses is recorded as the contract.
- Given the facade, when the supplier connects through WooCommerce's key-granting flow, then it can read products and orders, update fulfilment and tracking, and receive order webhooks signed like WooCommerce's.
- Given any change in the supplier's calls that the facade does not support, then the order falls back to the manual queue and the operator is alerted.
Technical notes: separate plugin; only the endpoints recorded in the spike.
Security/privacy: scoped API keys per supplier; only fulfilment fields exposed; written approval from the supplier before production use (terms of service).
Priority: Could, gated by the spike and the supplier's approval. Depends on: US-14.

### US-42 Supplier shipping methods and rates at checkout
As a customer, I want to choose between the shipping methods that can really deliver my cart, with a fair price and a delivery estimate, so that I know what I pay and when I receive it.
Acceptance criteria:
- Given a scheduled sync (daily, plus on demand from the admin), then each supplier's methods and rate tables are stored locally; checkout never calls a supplier API, so a supplier outage never blocks payment.
- Given a cart and a destination country, then the kit lists only methods with a rate for the cart's total weight (sum of variant weights, plus the store's packaging allowance); a method without a matching band is hidden, and if none remains the customer sees a neutral "we don't ship there yet" message.
- Given a method, then the customer price comes from the store's shipping price policy: pass-through of supplier cost, cost plus markup, flat price, or free over a cart threshold (combinable), with VAT applied by Medusa.
- Given a method, then the delivery estimate shown is today + supplier handling days + transit days, in working days, as a date range; the same estimate ("order today, delivered between X and Y") is available on the product page and cart for the visitor's country, before checkout.
- Given a supplier rate change of more than 10 %, then the operator is alerted; store prices that depend on it are not changed silently.
- Given a variant without a weight, then it cannot be published (US-06).
Technical notes: `SupplierFulfillmentProvider` returns synced methods in getFulfillmentOptions and prices calculated shipping options in calculatePrice through `ShippingQuoteService` (local rates + `ShippingPricePolicy` strategy from StoreConfig); `ShippingRateSyncJob`; `DeliveryEstimator`. The chosen method's supplier code travels with the order to the adapter. v1 assumes one supplier per cart; mixed-supplier carts are rejected at add-to-cart.
Security/privacy: none specific; rates are not personal data.
Priority: Must. Depends on: US-11, US-14.

### US-43 Conversion components in the storefront kit
As a store developer, I want unstyled, tested components for the proven conversion patterns, so that every store's product page and funnel follow the playbook and only the styling and copy change.
Acceptance criteria:
- Given a product page built from the kit, then it can show, in the playbook's order: benefit H1, hero media, price with compare-at price and the Omnibus 30-day lowest price, variant picker, sticky add-to-cart bar on mobile, photo-review strip right below the buy area, benefits block, how-to steps, before/after pair, FAQ block (with FAQ markup), guarantee reminder and closing call to action; each block is optional and ordered by the store's view.
- Given the buy area, then a trust bar (payment methods, returns, secure checkout), the delivery estimate (US-42) and the shipping and returns reminder render right above the button.
- Given a bundle or volume tiers (US-06), then a mini-bundle upsell near the price and a "buy more, save more" grid render with the saving explained.
- Given a store, then a bundle landing page template exists for warm traffic (email, SMS, retargeting), separate from the main product page, with no navigation leaks.
- Given an order, then the confirmation page shows the status page link (US-18), how-to content for the products bought and one logical next product.
- Given the email capture component, then it shows only with a store-defined benefit (discount or guide), records consent before sending to Dittofeed, appears at most once per visitor per 30 days, and never on checkout.
- Given any component, then breadcrumbs and related products are available, and all meet the US-08 performance budget and WCAG 2.2 AA.
Technical notes: React server and client components with no styling opinion; store views compose them; Storybook in the kit; a quiz component is not in Moduler (a store builds it in its views if it truly helps the choice).
Security/privacy: no third-party widget loads before consent; email capture is rate-limited.
Priority: Must. Depends on: US-08, US-29, US-42.

### US-44 Unit economics and daily P&L report
As an operator, I want each product's contribution margin and break-even ROAS and a daily P&L, so that budget decisions rest on contribution profit, not on how a campaign feels.
Acceptance criteria:
- Given a variant or bundle, then the admin shows price excl. VAT, COGS (supplier cost from US-31 + average shipping cost from US-42 rates), payment fees, return allowance, contribution margin before ads, break-even ROAS (AOV / margin) and break-even CPA.
- Given a target profit per order set by the store, then the target ROAS is shown beside break-even.
- Given a day, then the report shows revenue, COGS, shipping, payment fees, refunds, ad spend per channel (manual entry or CSV import in v1), MER (revenue / total ad spend) and contribution profit, with a free-text "cause" note per day.
- Given a supplier cost or rate change that pushes break-even ROAS above the store's alert threshold (default 2.5), then the operator is alerted.
- Given an export request, then the daily and per-product tables download as CSV for the store's spreadsheet dashboard.
Technical notes: admin page and scheduled aggregation; ad-platform APIs (Meta Marketing API) for spend are a later addition behind the same import.
Security/privacy: admin only; no personal data in the report.
Priority: Should. Depends on: US-31, US-42.

### US-45 Online withdrawal function
As a customer, I want to withdraw from my order online in two steps during the withdrawal period, so that I can use my legal right without writing to the store, as EU law requires since 19 June 2026.
Acceptance criteria:
- Given an order within its withdrawal period (from the order until 14 days after delivery, or the store's longer window), then a function labelled "Withdraw from contract here" (localised, with the exact wording a member state prescribes) is available on the order status page, in the account's order history, in every order email and in the footer, for guest orders too (order number and email, or the signed link). It stays available for the whole period.
- Given the function, then the customer gives or confirms only their name, the order (all items by default, or chosen items) and the email for the confirmation; a second step shows one button labelled "Confirm withdrawal" (localised), with no other content, pre-ticked box or bundled consent.
- Given a confirmed statement, then a `withdrawal_statement` is stored and an acknowledgement is emailed within 5 minutes (US-25), with the content of the statement and the date and time it was submitted.
- Given an order not yet SHIPPED, then the withdrawal cancels it through US-19 (supplier order cancelled or queued, payment refunded); given a SHIPPED or DELIVERED order, then a return is opened through US-19 and the acknowledgement carries the return instructions. The refund is issued within 14 days of the statement and may wait until the goods, or proof of their dispatch, are received.
- Given the period has ended, then the function is no longer offered, and an old link explains why and points to the contact page.
- Given a statement, then `order.withdrawn` is emitted; the commission is reversed when the refund is issued (US-19).
Technical notes: `WithdrawalWorkflow` and a store API route; `WithdrawalForm` kit component with store-supplied labels; reuses `ReturnWorkflow`. Exceptions to the right (for example a sealed hygiene product unsealed after delivery) are the store's to state before purchase; the statement is still accepted and the operator settles it on receipt.
Decision (proposed): one online function for cancelling and returning within the period, open to guests, rather than a separate cancel button.
Security/privacy: lookup needs order number and email, or a signed token; a wrong pair gets a neutral message (no order enumeration); rate-limited. The statement is kept for the order's legal retention as proof.
Priority: Must. Release: C1 (the rule already applies). Depends on: US-18, US-19, US-25.

### US-46 Saved cards and one-click buy
As a returning customer with an account, I want to pay with a card I saved before in one click, so that buying again takes seconds, as on Amazon.
Acceptance criteria:
- Given a signed-in customer at checkout, then an unticked option "Save this card for my next orders" is shown; when ticked, the card is saved at Stripe under the customer's Medusa account holder, and nothing but Stripe's ids is stored by Moduler.
- Given a customer with a saved card and a default address, then the product page, the account's "Buy again" and reorder links show "Buy now in one click": one tap opens a summary (items, address, shipping method and price, total, card brand and last 4 digits) with one button labelled "Order and pay" (localised; EU law requires the order button to state the obligation to pay), which places the order.
- Given Strong Customer Authentication is requested, then the 3-D Secure challenge shows in place; on failure, the cart stays open and the customer continues in the normal checkout.
- Given a click, then exactly one order is created (idempotency key), through the same order workflow, events and emails as a normal checkout.
- Given the account page, then the customer sees saved cards (brand, last 4, expiry) and can remove any; removing detaches it at Stripe.
- Given a guest, then no card is saved; Apple Pay, Google Pay, PayPal and Stripe Link stay the fast path.
- Given a reorder link in an email, then it opens the summary only once the customer is signed in (a magic link is allowed); an email link never pays by itself.
Technical notes: Medusa Payment Module account holders and the Stripe provider's saved payment methods (`setup_future_usage` on the payment session, `listPaymentMethods`); store API routes to list and remove saved methods behind customer authentication; `OneClickBuy` kit component; `SavedPaymentMethodService`.
Decision (proposed): customer-initiated payments only in v1: the customer always clicks. Charging a saved card without a click (automatic refills) is a merchant-initiated payment and belongs to subscriptions (US-38), with its own mandate.
Security/privacy: card data stays at Stripe; endpoints require customer authentication and check the account holder belongs to the customer; a session older than 30 days asks to sign in again before a one-click payment.
Priority: Should. Release: C2. Depends on: US-12, US-32.

### US-47 Admin interface: Medusa screens and Moduler extensions
As an operator, I want one admin where I manage orders, products, customers, reviews, suppliers, affiliates and reports, so that running a store never needs database access or a second back office.
Acceptance criteria:
- Given Medusa's built-in admin, then the operator can manage, with no Moduler code:
  - orders: list and filters, detail, fulfilment, cancellations, returns, exchanges, claims, order edits, refunds;
  - products: products, variants, options, prices and quantity tiers, inventory, categories, collections, tags, images;
  - customers and customer groups;
  - promotions, campaigns and price lists;
  - settings: regions, tax, currencies, sales channels, shipping options, store details;
  - users: invitations, profiles and second factor (US-03), publishable and secret API keys.
- Given Moduler's admin extensions (widgets and pages in the plugin), then the operator also has:
  - supplier manual queue and on-demand rate and catalog sync (US-15, US-42, US-31);
  - supplier status and tracking on the order detail page (US-18);
  - product safety information and claim approval on the product page (US-07);
  - review moderation (US-29);
  - affiliates, creator codes, commission report and payouts marked paid (US-21, US-23);
  - issued single-use coupons (US-20);
  - withdrawal statements on the order detail page (US-45);
  - unit economics and daily P&L (US-44);
  - outgoing webhook endpoints and their delivery log (US-48).
- Given any operator task described in this backlog, then it is reachable from the admin.
- Given a change made through a Moduler extension (claim approved, review moderated, queue order placed by hand, commission paid, webhook endpoint edited), then who did it and when is recorded.
Technical notes: Medusa admin dashboard; Moduler extensions are admin widgets (injected into Medusa pages) and admin routes (new pages) shipped in `@moduler/medusa-plugin`; Moduler adds no separate admin app.
Decision (proposed): Medusa's dashboard plus extensions, not a custom back office: less to build, and upgrades come with Medusa.
Security/privacy: admin users only, second factor required (US-03); admin API routes check the authenticated admin user; personal data shown only where the task needs it.
Priority: Must. Release: C1. Depends on: US-03.

### US-48 Outgoing webhooks for CRMs and other tools
As an operator, I want to send chosen commerce events to any HTTPS endpoint, so that a CRM or an automation tool (for example HubSpot, Brevo, n8n or Zapier) can use them without a Moduler code change.
Acceptance criteria:
- Given the admin, then the operator creates an endpoint with an HTTPS URL, the event types it receives (from the US-13 schema), and a purpose: OPERATIONS (order and fulfilment events) or MARKETING (behaviour and profile events).
- Given an event in the outbox, then each subscribed endpoint receives one POST with a versioned JSON payload, the `event_id`, and a signature header (HMAC-SHA256 over timestamp and body, secret per endpoint), so the receiver can verify it and drop duplicates.
- Given an endpoint with purpose MARKETING, then events reach it only for subjects with marketing consent (through `ConsentGuardSink`).
- Given a non-2xx response or a timeout (10 s), then delivery retries with exponential backoff for 24 hours, then is marked FAILED; after 50 consecutive failures the endpoint is disabled and the operator alerted.
- Given the admin, then the operator sees each endpoint's delivery log (status, attempts, response code), can resend a failed delivery, send a test event and rotate the secret.
- Given a payload, then it holds only the event's allow-listed properties; an endpoint gets email and name only when its event type needs them and its purpose allows it.
Technical notes: `OutgoingWebhookSink` implements `AnalyticsSink` and reuses the outbox, `event_delivery` and dispatcher (US-13); `webhook_endpoint` table; secrets encrypted at rest. Dittofeed stays the built-in marketing tool (US-24); webhooks serve any other tool.
Decision (proposed): one generic, signed webhook sink on the existing event pipeline rather than one adapter per CRM.
Security/privacy: HTTPS only; destinations resolving to private or local addresses are refused (no server-side request forgery); each new endpoint is a new data recipient and is listed in the store's privacy policy; secrets never shown again after creation.
Priority: Should. Release: C2. Depends on: US-13, US-10.
