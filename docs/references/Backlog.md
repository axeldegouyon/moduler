# Moduler – Backlog

## Objective

Moduler lets us open a new EU store by writing only config, products, pages and views. Each store is a thin repo created from a starter and consumes two separately versioned packages, kept apart in code:

- **Moduler Core** is the backend: a Medusa plugin providing the commerce engine, payment integrations (Stripe, including cards, Apple Pay, Google Pay and buy-now-pay-later, and PayPal), promotions and coupons, affiliate attribution, event tracking integrations, supplier orchestration, order workflows and unit-economics reporting. It exposes supplier-neutral shipping methods, rates and order stages through a swappable supplier adapter, with a manual queue as fallback. It has no storefront UI of its own.

- **The Moduler Storefront Kit** is the ready-made Next.js frontend: the customer-facing storefront, including product pages, bundles, trust and delivery information, email capture, checkout, order status and the conversion building blocks defined by the team's e-commerce and website playbooks. It consumes Moduler Core through its integration interfaces. A store can fork and customize it, or replace it with a custom storefront.

Each store has one supplier in v1, connected exclusively through an API (official or integrated by us). Changing supplier means implementing a new adapter, never changing checkout, the storefront, the order status page or the underlying workflows.

## Status of v1

US-01 to US-48 are built, except for what this table says. Automated tests cover the acceptance criteria that do not need an account at a third party.

| Story | What remains |
|---|---|
| US-01 | Publish the packages on npm, and time a first store with Stripe's test mode |
| US-12, US-40, US-44 | Try them with test accounts at Stripe and PayPal: they are tested against simulated answers |
| US-13, US-30, US-46 | Check the events of a real Pixel and of a real Google Ads account |
| US-25 | Connect an email provider and publish SPF, DKIM and DMARC for each store |
| US-38 | Try a local method such as Bancontact in Stripe's test mode |
| US-42 | Write a first real supplier adapter, in a store's project: only the sandbox and the manual queue exist |
| US-45 | Have a native speaker review French, Spanish and German; add the other languages |
| US-47 | Try the automatic update from GitHub on a real server |
| US-43 | Activate PayPal Payouts and Stripe Connect, then try a payout in test mode |

To confirm with counsel: how long a consent proof is kept (US-10), the withdrawal wording of each country (US-32), and the subscription rules of each market (US-44).

## User Stories

### US-01 – Moduler packages, starter and brand-neutral CI

As a store developer, I want Moduler as two versioned packages plus a starter store, so that opening a store means config and content, and upgrading means a version bump.

**Acceptance criteria**

- Given the Moduler monorepo, when a release is tagged, then `@modulerjs/medusa-plugin` and `@modulerjs/storefront-kit` are published on npm by a trusted workflow, without any token, with a semantic version and changelog.
- Given the starter, when a developer creates a store from it, adds config and seed data and runs it, then a paid test order (Stripe test mode) completes in under one working day with no change inside Moduler packages.
- Given the starter storefront, then its views form a complete, neutral default theme (home, category, product, bundle landing, cart, checkout, order confirmation, order status, account, withdrawal, legal pages) built only from kit components and one design-tokens file (colours, type, spacing, radius), meeting WCAG 2.2 AA and the US-08 performance budget, so that a new store starts by replacing tokens, copy and images rather than writing views from scratch.
- Given any change to Moduler packages, when CI runs, then a brand-neutrality check fails the build on any store name, domain, colour or copy listed in a deny-list, and lint, type check, unit and contract tests pass.

- Moduler ships as versioned packages (`@modulerjs/medusa-plugin`, `@modulerjs/storefront-kit`) plus a starter store repo.
- Moduler is built on Medusa's extension points and never forks Medusa core. Upstream contributions cover bugs, generic hooks and standalone packages.
- TypeScript everywhere, with the same frontend split as Medusa: React + Vite for the admin extensions (US-33), Next.js for the storefront kit and store views (US-08).
- One isolated stack per store: own backend, database, Stripe account, email, marketing and analytics tools. An instance never serves several stores. Brands stay isolated in customers, GDPR controller, admin and payouts.

| | |
|---|---|
| Technical | Monorepo with `packages/medusa-plugin`, `packages/storefront-kit`, `packages/config` (config and event schemas, ports to suppliers, emails, marketing and events), `packages/integration-*` (US-46), `packages/supplier-testkit` (US-16); the starter is its own repository, `moduler-web-template`; Changesets for versions; Medusa plugin build (`.medusa/server`). Deployment: one Docker Compose stack per store (Medusa, storefront, Postgres, Redis, and the tools the store chooses: Dittofeed lite, Umami, uptime checks, backups) behind Caddy with TLS; nightly off-server backup of the Postgres databases and uploaded files with a monthly restore test; uptime alerts. ClickHouse, which only holds Dittofeed's event history, is not backed up. |
| Security | No secrets in any repo; only `.env.example` committed; npm trusts one workflow and one approved environment, so there is no registry token to leak. |
| Priority | Must |
| Depends on | – |

### US-02 – Store configuration contract

As a store developer, I want each setting in one typed and validated place, so that a wrong or missing one is refused at once instead of failing at checkout.

**Acceptance criteria**

- Given a config file or an environment with a missing or wrong value (default region, Stripe key), when the backend or storefront boots, then it stops with a message naming the key or the variable.
- Given any setting, then it is in one place only: the config file for what goes with the code (languages, regions, limits), the environment for secrets, addresses and services, the database for what an operator decides (US-49).

| | |
|---|---|
| Technical | Schemas validated with Zod, which also give the names of the variables; secrets read from environment, never from the config file; the plugin and kit read config, never hard-code store values. |
| Security | Config file contains no secrets; secret names only. |
| Priority | Must |
| Depends on | US-01 |

### US-03 – Security baseline

As an operator, I want every store hardened by default, so that customer data and the admin stay protected.

**Acceptance criteria**

- Given the admin, then it is reachable only over HTTPS, and every admin user signs in with a strong password and a second factor (TOTP from Medusa's Auth Module, with recovery codes); an admin user without a second factor cannot reach any admin screen.
- Given more than N requests per minute from one IP on login, checkout, coupon, review, tracking or affiliate-link endpoints, then requests are throttled with a neutral error.
- Given a dependency with a known critical vulnerability, when CI runs, then the build fails.

| | |
|---|---|
| Technical | Rate limiter middleware (per process), CSP and security headers in the kit, a same-origin API route as the browser's only door, bot protection on public forms. |
| Security | Least-privilege DB user per service; errors never leak stack traces or internal ids. |
| Priority | Must |
| Depends on | US-01 |

### US-04 – Observability and error handling

As an operator, I want structured logs, error tracking and alerts, so that a failed payment, supplier order or event delivery is noticed within minutes.

**Acceptance criteria**

- Given a supplier order or outbox event that fails its last retry, then the operator is alerted with the order number.
- Given a problem that lasts, then the operator is alerted once, then once a day until it is solved; a scheduled run that was skipped never hides it.
- Given any log line, then it contains no email, phone, address or payment data.

| | |
|---|---|
| Technical | JSON logs with correlation id per cart/order, error tracker, uptime checks on storefront, API and webhooks. |
| Security | PII scrubbing in the logger; log retention 30 days. |
| Priority | Must |
| Depends on | US-01 |

### US-05 – Regions, tax, currency and locales

As a shopper, I want prices in my currency with VAT included, in my language, so that I know exactly what I pay.

**Acceptance criteria**

- Given a region in config, then prices show in its currency, VAT included, and the UI uses the store's default locale with others available.
- Given a product translated in the catalog file, then its pages, cart and structured data use the language of the visitor.
- Given a cart shipped to a country, then that country's VAT is applied per product (OSS-ready).

| | |
|---|---|
| Technical | Medusa regions and tax regions seeded from config; the country chooses the region, and a locale such as `fr-BE` its market; the texts of Moduler are in `@modulerjs/languages` (US-45), pages in the store repo, product translations in the database. Products, categories and options are translated through Medusa's Translation Module; a text without a translation shows in the default language. |
| Security | None specific. |
| Priority | Must |
| Depends on | US-02 |

### US-06 – Catalog seeding, import and bundles

As a store developer, I want to load products, variants, prices, categories and bundles from a catalog file, so that a store's catalog is reproducible, without being in the store's code.

**Acceptance criteria**

- Given a catalog file with its pictures, when the import runs twice, then the catalog is identical (idempotent by handle and SKU).
- Given a deployment, then the store config is applied and no product changes.
- Given a store that already has products, then the sample products are refused.
- Given a bundle, then it lists component variants and quantities, its price is set explicitly, and stock is reserved for each component.
- Given quantity price tiers in the file (e.g. 1, 2, 3+), then they are stored as Medusa prices with minimum quantities and the cart applies them without a coupon ("buy more, save more").
- Given product attributes defined by the store (e.g. a cosmetics store's ingredient list), then they are stored as typed product attributes without a Moduler code change.

| | |
|---|---|
| Technical | Medusa products, variants, categories, inventory kits for bundles; store-defined attribute definitions in the file. Three commands of the starter: `configure`, `import` and `demo`. Pictures go through Medusa's file module, once per content. |
| Security | None specific. |
| Priority | Must |
| Depends on | US-05 |

### US-07 – Product safety information and approved claims

As an operator, I want each product to carry its GPSR information and evidence-backed claims, so that no listing breaks EU product-safety or advertising rules.

**Acceptance criteria**

- Given a product missing manufacturer name and address, EU responsible person (when the maker is outside the EU), identifier or warnings, when the operator publishes it, then publishing is blocked with the list of missing fields.
- Given a claim without an evidence reference, then it cannot be approved; only approved claims are exposed to the storefront.

| | |
|---|---|
| Technical | `product_safety_info` and `approved_claim` in the plugin; admin widget; category-specific fields stay store attributes (US-06). |
| Security | Operator-only edits; who approved each claim is recorded. |
| Priority | Must |
| Depends on | US-06 |

### US-08 – Storefront kit: data layer, SEO and price display

As a store developer, I want typed data hooks and server helpers for catalog, cart, checkout and account, so that store views contain presentation only.

**Acceptance criteria**

- Given a view, then it gets data only through kit helpers; no view calls the Medusa API directly.
- Given a discounted price, then the kit exposes the lowest price of the previous 30 days for display (Omnibus).
- Given a build, then sitemap, robots, canonical URLs and structured data (Product with price, availability and review rating; BreadcrumbList; FAQ where a page has one) are generated from catalog data.
- Given the starter views on 4G mobile, then home, product and checkout pages meet LCP < 2.3 s, CLS < 0.1 and INP < 200 ms; CI fails the build when a Lighthouse budget (including total third-party script weight) is exceeded.

| | |
|---|---|
| Technical | TypeScript; Next.js server components by default, client components only where the page is interactive; `Catalog` on the server and `/api/store` for the browser, in place of the Medusa JS SDK; revalidation when the catalog changes; prices recorded daily in `price_day` for the Omnibus price; unstyled primitives (cart drawer, price, variant picker) that store views compose; budgets checked with `lighthouse`. |
| Security | Output encoding of all catalog text; no third-party script before consent except Umami. |
| Priority | Must |
| Depends on | US-05, US-06 |

### US-09 – MDX pages and required legal pages

As a store developer, I want pages as MDX files in the store repo, so that content ships with the views and needs no CMS.

**Acceptance criteria**

- Given the store repo, when it builds, then the build fails unless Terms, Privacy, Shipping, Returns, Legal notice, Contact and Cookie policy pages exist for every locale.
- Given an MDX page, then it may embed approved kit components (product grid, product card, bundle offer, FAQ, email capture, contact form) and nothing executable beyond them.
- Given a guide or landing page (guide, comparison, listicle, advertorial), then its front matter names a category and related products; the kit renders breadcrumbs and the related-product links with descriptive anchors, and lists the page in the sitemap.
- Given two pages declaring the same main keyword in front matter, then the build warns (one query, one page).

Pages are MDX in the store repo, versioned with the views; Moduler has no CMS.

| | |
|---|---|
| Technical | MDX renderer in the kit; page front-matter for SEO; footer links generated from the page list. |
| Security | No raw HTML injection from MDX; contact form rate-limited. |
| Priority | Must |
| Depends on | US-01 |

### US-10 – Consent management

As a visitor, I want to refuse tracking as easily as I accept it, so that my privacy choice is respected.

**Acceptance criteria**

- Given the banner, then "Refuse" is as visible as "Accept", purposes are `analytics`, `marketing`, and nothing but Umami without its replays loads before a choice.
- Given a store whose tools need no consent, then no banner is shown; given one purpose only, then the visitor is asked for that one.
- Given a choice, then a `consent_record` is stored with purpose, policy version and pseudonymous id, and the choice is asked again after 6 months.
- Given the server receives an event, then it can check consent for the visitor or customer before any consent-gated sink sends it.

| | |
|---|---|
| Technical | Banner and `ConsentManager` in the kit; consent API in the plugin used by `ConsentGuardSink` (US-13). |
| Security | ePrivacy/GDPR; CNIL rules for France; consent proof retained 5 years (to confirm with counsel). |
| Priority | Must |
| Depends on | US-08 |

### US-11 – Cart and guest checkout

As a shopper, I want to check out as a guest in a few taps, so that I am not forced to create an account.

**Acceptance criteria**

- Given a cart, when checking out, then no account is required.
- Given a cart over the store's free-shipping threshold, then shipping is free.
- Given a successful payment, then exactly one order is created even if the shopper refreshes or the webhook arrives twice.

| | |
|---|---|
| Technical | Medusa cart and checkout workflows; shipping options from config; address validation. |
| Security | Cart cookie is strictly necessary and carries only the cart id. |
| Priority | Must |
| Depends on | US-05, US-08 |

### US-12 – Payments: Stripe and PayPal, open to other providers

As a shopper, I want to pay by card, Apple Pay, Google Pay, PayPal or buy-now-pay-later, so that I use the method I trust.

**Acceptance criteria**

- Given the checkout, then the Stripe Payment Element shows the methods enabled in the store's Stripe payment method configuration (cards, Apple Pay, Google Pay, Link and, above the store's configured cart value, a buy-now-pay-later method such as Klarna), and a PayPal button from Moduler's own PayPal provider sits next to it.
- Given PayPal, then the shopper approves in PayPal's window; the order is created on PayPal (Orders API), captured once our order is completed, and PayPal Pay Later appears where PayPal offers it.
- Given the checkout page on mobile, then accepted payment methods are visible above the fold.
- Given a payment confirmed by either provider (webhook or capture response), then the payment is captured and the order completed exactly once; given a failed or cancelled payment, then the cart stays open.
- Given a refund from the admin, then it goes back through the provider that took the payment (Stripe or PayPal), fully or partially.
- Given a store that needs another provider (for example Mollie or Adyen), then it is added as a Medusa payment provider package and enabled per region in `.env`, with no change to checkout, orders, refunds or events; the kit renders it through a payment-method renderer registered by that provider.

Stripe (Medusa's official provider) and PayPal (Moduler's own provider package) both sit behind Medusa's payment provider interface. Any other provider is a package plus config.

| | |
|---|---|
| Technical | Official Medusa Stripe provider with automatic payment methods and `paymentMethodConfiguration`; `@modulerjs/integration-payment-paypal`, a Medusa payment module provider on PayPal's REST Orders API (create, authorize, capture, refund, webhooks), with PayPal's JS SDK buttons in the same package; providers enabled per region from `paymentProviders`; money is held at checkout and captured once the order exists; one webhook route per provider; 3-D Secure by Stripe. |
| Security | Card data never touches our servers (Stripe Elements, PayPal window); webhook signatures verified (Stripe signature, PayPal webhook verification); provider secrets only in the backend environment. |
| Priority | Must |
| Depends on | US-11 |

### US-13 – Commerce event schema and outbox pipeline

As the platform, I want every commerce event written once to an outbox and fanned out to sinks, so that CRM and analytics get the same facts, exactly once, and only with consent.

**Acceptance criteria**

- Given a domain event (`product.viewed`, `cart.updated`, `checkout.started`, `order.placed`, `order.stage_changed`, `order.shipped`, `order.delivered`, `order.refunded`, `review.requested`, `affiliate.attributed`, and others), then one outbox row is written in the same transaction with a unique `event_id`. This list is not exhaustive: each story that emits a new event adds it to the schema when it is developed.
- Given a sink fails, then delivery retries with backoff and never duplicates (sinks receive `event_id`).
- Given no consent for a purpose, then sinks of that purpose (Meta) receive nothing; the marketing tool receives events only for profiles with an email.
- Given an event, then its properties contain no free-text PII; customer ids are pseudonymous outside the store.
- Given a release of Moduler or a store, then an automated test purchase on staging asserts that `product.viewed`, add to cart, `checkout.started` and `order.placed` reach the outbox, the analytics tool and Meta's test events (tracking is checked after every theme or app change).

One event schema, emitted once and fanned out by consent. The outbox makes delivery reliable, because Medusa's event bus is not transactional. Analytics tools run in the browser (US-27) or as a sink the store installs.

| | |
|---|---|
| Technical | `event_outbox` table, `EventDispatcher` run every minute, `EventSink` port in `@modulerjs/config`, `ConsentGuardSink` decorator; `order.placed` is written in a step of Medusa's cart completion, undone if it fails; browser events from the kit's `track()` go through the storefront's route to the same pipeline, with marketing consent only. |
| Security | Event schema versioned; allow-listed properties per event. |
| Priority | Must |
| Depends on | US-01, US-10 |

### US-14 – Supplier port and adapter registry

As the platform, I want the store's single supplier behind one `SupplierGateway` interface, with its connector chosen in the admin, so that changing supplier is a new adapter, not a rewrite.

**Acceptance criteria**

- Given two adapters, when the same contract test suite runs on both, then both pass.
- Given an active supplier with the connector `manual`, when an order is routed, then the manual adapter is used without code change.
- Given a connector, then it lists the keys it needs; the admin shows those that are missing, never their values.
- Given several suppliers, then one is active and gets the new orders; the orders already sent stay with theirs.
- Given a supplier that lacks a key, a rate or a product of the active one, when an operator activates it, then nothing changes and the message says what is missing.
- Given an adapter lacking a capability (cancel, returns, tracking), then `capabilities()` says so and the workflow falls back to the manual queue.
- Given any adapter, then it translates its own order statuses into Moduler's fulfilment stages (RECEIVED, PREPARING, SHIPPED, DELIVERED, CANCELLED) or a HOLD, through a status map shipped with the adapter; Moduler never reads a supplier status string.
- Given any adapter, then it returns its shipping methods and rate table in Moduler's format (method code, countries, weight bands in grams, cost, currency, handling and transit days).

Each store has one active supplier in v1. Only suppliers with an order API (official or integrated by us) are supported; each is one adapter package implementing this port, with order calls, a rate table and a status map. The manual queue (US-15) is only the fallback.

| | |
|---|---|
| Technical | Only suppliers with an order API are integrated; the port is in `@modulerjs/config`: placeOrder, cancelOrder, getOrderSnapshot, createReturn, fetchCatalog, listShippingMethods, fetchShippingRates, verifyCallback, capabilities; `SupplierGatewayRegistry` factory; a Medusa fulfillment module provider exposes the shipping methods and prices (US-18), and `OrderRouting` hands the order off. |
| Security | Supplier credentials in the secret store; adapters receive only fulfilment fields. |
| Priority | Must |
| Depends on | US-02 |

### US-15 – Manual fallback queue

As an operator, I want a queue in the admin of orders whose API hand-off failed, so that no paid order is stuck when a supplier API is down.

**Acceptance criteria**

- Given an order that failed its API hand-off 3 times, then the queue lists items, supplier SKUs and the shipping address to place it by hand in the supplier's portal.
- Given the operator enters the supplier reference, then the supplier order moves to SUBMITTED; given a tracking number, then a shipment is created and the customer notified.
- Given an order still PENDING after 12 hours, then the operator is alerted.

The supplier connects only through its API adapter (US-14); the manual queue is the fallback when an API call fails.

| | |
|---|---|
| Technical | Admin route and widget; same state machine as automated adapters. |
| Security | Admin only; address shown only for orders in the queue. |
| Priority | Must |
| Depends on | US-14 |

### US-16 – Supplier contract suite and sandbox adapter

As a store developer, I want a contract test suite for the supplier port and a sandbox supplier that implements it end to end, so that the port is proven before any real supplier exists and each store's supplier adapter is written against a fixed contract.

**Acceptance criteria**

- Given the contract suite, then any adapter is checked for: idempotent order placement (retry never duplicates), order snapshots mapped to fulfilment stages or HOLD, an unknown supplier status mapped to HOLD, shipping methods and weight-band rates in Moduler's format, cancel and return capabilities declared, and callback verification.
- Given the sandbox adapter, then it simulates a supplier API: accepts orders, advances them through configurable statuses on a schedule, sends signed callbacks, exposes a rate table and fails on demand, so that routing, status sync, the status page and checkout shipping run end to end in the starter and in CI.
- Given recorded fixtures from a real supplier (requests and responses), then the suite can replay them against that supplier's adapter.

| | |
|---|---|
| Technical | Package `@modulerjs/supplier-testkit` (contract suite + sandbox adapter); the starter store uses the sandbox adapter by default. Real supplier adapters are separate packages built in each store's project. |
| Security | Sandbox uses generated data only; fixtures must be stripped of personal data. |
| Priority | Must |
| Depends on | US-14 |

### US-17 – Order routing workflow

As the platform, I want each paid order sent to the supplier through the gateway, so that fulfilment starts without a human copying data.

**Acceptance criteria**

- Given a captured payment, then exactly one `supplier_order` is created with status PENDING and a unique idempotency key.
- Given the hand-off status (PENDING→SUBMITTED, PENDING→IN_MANUAL_QUEUE, any→CANCELLED by rule), then any other transition is rejected.
- Given a supplier order is accepted, then its fulfilment stage starts at RECEIVED; the stage only moves forward (RECEIVED→PREPARING→SHIPPED→DELIVERED, or CANCELLED before SHIPPED), and HOLD is a flag beside the stage, never a stage the customer sees.
- Given a paid order that cannot be routed (a variant without a supplier SKU, a refused capture, a restart), then it is tried again until it is routed or cancelled, and the operator is alerted at most once a day.
- Given 3 failed attempts, then the order falls back to the manual queue and the operator is alerted.

| | |
|---|---|
| Technical | `OrderRouting` service, safe to repeat: the supplier order and its idempotency key exist before the call, and an order waits in `unrouted_order` from its creation until it is routed or cancelled, however long that takes; a job retries every 5 minutes, then at least once an hour; variant-to-supplier-SKU mapping (US-36). |
| Security | Full payloads never logged. |
| Priority | Must |
| Depends on | US-12, US-14, US-15 |

### US-18 – Supplier shipping methods and rates at checkout

As a customer, I want to choose between the shipping methods that can really deliver my cart, with a fair price and a delivery estimate, so that I know what I pay and when I receive it.

**Acceptance criteria**

- Given a scheduled sync (daily, plus on demand from the admin), then the supplier's methods and rate tables are stored locally; checkout never calls a supplier API, so a supplier outage never blocks payment.
- Given a cart and a destination country, then the kit lists only methods with a rate for the cart's total weight (sum of variant weights, plus the store's packaging allowance); a method without a matching band is hidden, and if none remains the customer sees a neutral "we don't ship there yet" message.
- Given a method, then the customer price comes from the store's shipping price policy: pass-through of supplier cost, cost plus markup, flat price, or free over a cart threshold (combinable), with VAT applied by Medusa.
- Given a method, then the delivery estimate shown is today + supplier handling days + transit days, in working days, as a date range; the same estimate ("order today, delivered between X and Y") is available on the product page and cart for the visitor's country, before checkout.
- Given a supplier rate change of more than 10 %, then the operator is alerted; store prices that depend on it are not changed silently.
- Given a variant without a weight, then it cannot be published (US-06).

| | |
|---|---|
| Technical | `SupplierFulfillmentProvider` returns synced methods in getFulfillmentOptions and prices calculated shipping options in calculatePrice through `ShippingQuoteService` (local rates + `ShippingPricePolicy` strategy from StoreConfig); `SupplierSync`, run daily; delivery estimate in working days. The chosen method's supplier code travels with the order to the adapter. |
| Security | None specific; rates are not personal data. |
| Priority | Must |
| Depends on | US-11, US-14 |

### US-19 – Order status sync, timeline page and tracking

As a customer, I want a page showing where my order is (received, being prepared, shipped, delivered) with dates and tracking, so that I don't need to contact support.

**Acceptance criteria**

- Given a supplier snapshot (callback, poll every 2 hours for orders not yet delivered, or operator entry), then the adapter's stage is applied, an `order_stage_event` is stored with its date and source, and `order.stage_changed` is emitted (plus `order.shipped` or `order.delivered`) within 1 hour.
- Given a stage that would move backwards, or the same snapshot twice, then nothing changes.
- Given the status page opened from an email link (signed token, 90 days) or by order number + email, then it shows the four-step timeline with the date each step was reached, the estimated delivery window (US-18, replaced by the supplier's planned date once known), carrier and tracking links; otherwise a neutral message.
- Given a HOLD, then the customer still sees the last stage and the operator is alerted with the supplier's message.
- Given a store, then step labels, wording and styling come from its views and locale files; Moduler ships neutral defaults and the stage codes only.

| | |
|---|---|
| Technical | `OrderStatusSync`, `inbound_webhook` inbox, callback signature checked by the adapter; stages are mirrored to Medusa's fulfilments; `OrderStatusPage` in the storefront kit renders the view of `OrderStatusService`. |
| Security | Signed links (HMAC, expiry), no order enumeration, rate-limited lookup; page shows first name and city only, never the full address. |
| Priority | Must |
| Depends on | US-17, US-18 |

### US-20 – Cancellation before dispatch and returns

As a customer, I want to cancel before shipping or return within 14 days, so that buying feels safe.

**Acceptance criteria**

- Given an order not yet SHIPPED, when the operator cancels it, then the supplier order is cancelled (or flagged in the queue) and the payment refunded.
- Given a delivered order within the store's return window (default 14 days), then a return request is created, the supplier return initiated or queued, and the refund issued on receipt.
- Given a refund, then `order.refunded` is emitted and any affiliate commission on the refunded amount is reversed.
- Given an online withdrawal statement (US-32), then it starts the cancellation (not yet SHIPPED) or the return (SHIPPED or DELIVERED) above.

| | |
|---|---|
| Technical | `OrderChanges` on Medusa returns and refunds; `SupplierGateway.createReturn` with manual fallback. |
| Security | Refund only to the original payment method. |
| Priority | Must |
| Depends on | US-12, US-17 |

### US-21 – Coupon codes

As an operator, I want percentage, fixed-amount and free-shipping codes with limits, so that I can run offers and automated incentives.

**Acceptance criteria**

- Given a code with a usage limit, start and end dates or a minimum cart value, then it applies only within those limits, with a clear reason when refused.
- Given an automation (US-26), when it requests a single-use code from a template promotion, then a unique code is issued, valid for N days, bound to the profile's email.
- Given the store's stacking rule (default: one code per order), then a second code replaces or is refused.

| | |
|---|---|
| Technical | Medusa promotion module and campaigns; `CouponIssuer` service for single-use codes; admin list of issued codes. |
| Security | Code validation rate-limited (no brute force); codes are not personal data unless bound to an email. |
| Priority | Must |
| Depends on | US-11 |

### US-22 – Affiliates and creator codes

As an operator, I want to register affiliates, each with a personal code and commission rate, so that creators bring sales we can credit.

**Acceptance criteria**

- Given an affiliate, then it has a unique handle, one or more promotion codes, a commission rate (default from config) and a status.
- Given an order using an affiliate's code, then the order is attributed to that affiliate with source `code`.
- Given an affiliate's own email on the order, then no commission is earned (self-referral).

| | |
|---|---|
| Technical | `affiliate` module linked to Medusa promotions and orders via module links. |
| Security | Affiliate stores handle, contact email and rate only; no bank data; payout details are handled in US-43. |
| Priority | Must |
| Depends on | US-21 |

### US-23 – Affiliate links with consent-aware attribution

As an affiliate, I want a share link that credits me, so that followers who click and buy count as mine.

**Acceptance criteria**

- Given a visit on `/r/{handle}` or `?ref={handle}`, when the visitor has accepted marketing cookies, then a first-party attribution cookie is set for the store's window (default 30 days) and the order is attributed with source `link`.
- Given no marketing consent, then no attribution cookie is set and the page shows the affiliate's code, which the shopper can apply in one tap.
- Given both a link and a different code on one order, then the code wins (explicit action beats a passive click).

Codes always attribute; links attribute only with marketing consent, because affiliation trackers are not exempt from consent under French CNIL rules; without consent the link shows the creator's code.

| | |
|---|---|
| Technical | `/r/{handle}` page and `ReferralNotice`, shown on any page opened with `?ref=`; a code applied before the cart has a product waits for the first one in an `HttpOnly` cookie; attribution stored on the cart; last click within the window. |
| Security | CNIL: trackers used to bill affiliation require consent; no server-side fingerprinting after a refusal. |
| Priority | Must |
| Depends on | US-10, US-22 |

### US-24 – Profile and event sync with the marketing tool

As the marketing system, I want customer profiles and commerce events, so that journeys trigger on real behaviour.

**Acceptance criteria**

- Given an email captured (checkout, newsletter form, account), then `identify` creates or updates the profile with locale, marketing opt-in and store id.
- Given events from the outbox, then each reaches the marketing tool once, keyed by `event_id`.
- Given an unsubscribe in the marketing tool or an opt-out on the store, then both sides agree within 1 hour.
- Given a store that uses another marketing tool, then it installs an adapter and names it in `.env`, without a change in Moduler.

Dittofeed is the first integration. It is self-hosted (lite stack: Postgres + ClickHouse) in each store's own stack; an instance is never shared between stores.

| | |
|---|---|
| Technical | `MarketingGateway` port in `@modulerjs/config`, chosen by `marketing.adapterKey`; `MarketingSink` (implements `EventSink`) sends the events through it; `DittofeedMarketing` is the first adapter (US-46); one Dittofeed instance per store; write key per store in env. |
| Security | DPA with the marketing tool's host; minimal traits; no payment data. |
| Priority | Must |
| Depends on | US-13 |

### US-25 – Transactional emails

As a customer, I want order confirmation, shipping, delivery and refund emails, so that I always know where my order stands.

**Acceptance criteria**

- Given an order placed, entering PREPARING, shipped, delivered or refunded, then the matching email (with the status page link) is sent within 5 minutes in the customer's locale, whether or not they opted in to marketing.
- Given templates, then Moduler ships neutral defaults that each store can reword, in its repo with SMTP or in its Dittofeed workspace.
- Given a store without Dittofeed, then the emails still go out through any SMTP server.

| | |
|---|---|
| Technical | Emails about orders are a sink of the event pipeline (US-13); the others go through a Medusa notification provider; both call the `TransactionalMailer` port, chosen by `email.adapterKey`. First integrations: `SmtpMailer` and `DittofeedMailer` (US-46). Neutral defaults in English and French; `setupIntegrations` creates them in Dittofeed and never replaces the store's own. Email provider (e.g. Amazon SES or Resend, EU region) behind SMTP or configured in Dittofeed. |
| Security | SPF, DKIM and DMARC on the store domain; no marketing content in transactional emails. |
| Priority | Must |
| Depends on | US-19, US-24 |

### US-26 – Lifecycle automation kit (cart, review ask, win-back)

As an operator, I want the events and incentives that common journeys need, so that each store only writes its email copy.

**Acceptance criteria**

- Given a cart with an email and no order, then `cart.abandoned` is emitted at 1 hour, 24 hours and 72 hours (step 1, 2, 3: reminder, proof, offer), the third with a single-use code from US-21; `cart.lost` is emitted after 7 days.
- Given an identified visitor who viewed a product with marketing consent and added nothing to cart within 24 hours, then `product.browse_abandoned` is emitted once per product per 14 days.
- Given an order, then a post-purchase sequence is emitted: `order.delivered` (how to use), `review.requested` after the store's delay (default 14 days, signed review link with photo upload), and `order.cross_sell_due` after the store's repurchase delay with the products bought.
- Given no purchase for the store's inactivity window (default 30 days; each store may set its own, e.g. to match how long its products last), then `customer.inactive` is emitted once per window; a second event after 7 more days carries a single-use code.
- Given a marketing contact with no open or click for 90 days, then it is suppressed from campaigns (deliverability) and a `contact.suppressed` event is logged.
- Given a purchase, then every pending cart-recovery journey for that cart stops.
- Given Moduler, then journey definitions for these flows are created as templates in each store's Dittofeed workspace, and another marketing tool receives the same events.

Lifecycle delays (abandoned cart, review request, repurchase, inactivity) are store settings with Moduler defaults.

| | |
|---|---|
| Technical | Scheduled jobs in the plugin; resume link restores the cart; `setupIntegrations` creates the journeys in Dittofeed, stopped until the operator reviews them. |
| Security | Marketing journeys only for opted-in profiles; one-click unsubscribe. |
| Priority | Must |
| Depends on | US-21, US-24 |

### US-27 – Cookieless analytics

As an operator, I want traffic, sources and funnel steps for every visitor, so that I measure the whole funnel without a cookie.

**Acceptance criteria**

- Given any page, then a pageview with UTM source is recorded, with no cookie or local storage.
- Given `add_to_cart`, `checkout_start` and `purchase`, then each appears in Umami with at most 2 properties.
- Given a store that uses another analytics tool, then it installs a tracker and names it in `.env`; the tool loads only with the consent it declares.

Umami covers web analytics: cookieless measurement plus funnels, journeys, revenue, attribution and consent-gated replays in one tool. It is self-hosted next to each store's stack and runs in the browser, beside the server-side event pipeline (US-13).

| | |
|---|---|
| Technical | `Tracker` port in `@modulerjs/config/browser`, chosen by `analytics.adapterKeys`; Umami is an integration (US-46), self-hosted, with a website id per store in config. |
| Security | No PII in properties. |
| Priority | Must |
| Depends on | US-08 |

### US-28 – Verified reviews

As a customer, I want to review a product I received, so that other shoppers see real opinions.

**Acceptance criteria**

- Given a delivered order, then a single-use review link valid 30 days is issued per order.
- Given a submission without a valid link, then it is rejected.
- Given a review, then it may carry up to 3 photos; images are re-encoded with metadata (EXIF, GPS) stripped and published only after moderation.
- Given a review, then it is published after moderation with publish consent and labelled "verified buyer"; ratings feed product structured data; the display API returns photo reviews first.

| | |
|---|---|
| Technical | `ReviewDesk`, `review_invite`, `review` in the plugin; kit components for display. The link is issued again at each sending, because only its hash is stored. |
| Security | Token hashed at rest; display name only; removable on request; no fake or incentivised reviews. |
| Priority | Must |
| Depends on | US-19, US-25 |

### US-29 – GDPR rights and retention jobs

As a customer, I want to export or erase my data, so that I stay in control.

**Acceptance criteria**

- Given a request confirmed by an email link, then an export is delivered within 30 days (target 48 hours).
- Given an erasure, then personal data is anonymised in Medusa, the marketing tool and the outbox, except invoice data under legal retention.
- Given the nightly job, then expired consent-free data (outbox rows after 30 days, review invites, webhooks) is purged, after the periods the store sets.
- Given a store that turns it on, then the nightly job also deletes the orders whose legal retention has ended, with everything that belongs to them.

| | |
|---|---|
| Technical | `PrivacyService`, `DataRetention`, `OrderRetention`; periods in the `retention` settings; an erasure covers Medusa's customers, open carts, saved cards and sent emails, the marketing tool, the outbox and reviews. Umami holds nothing that identifies a person, so there is nothing to erase there. The confirmation page gives the export at once. |
| Security | Identity verified before any export or erasure; actions logged without PII. |
| Priority | Must |
| Depends on | US-13, US-24 |

### US-30 – Meta Pixel and Conversions API

As an operator, I want Meta to receive purchases from the server as well as the browser, so that ad optimisation works despite blockers.

**Acceptance criteria**

- Given marketing consent, then the Pixel fires `ViewContent`, `AddToCart`, `InitiateCheckout`, `Purchase` with an `event_id`, and CAPI sends the same events with the same `event_id`.
- Given no consent, then neither Pixel nor CAPI sends anything.
- Given a store that does not name `meta` in `analytics.adapterKeys`, then nothing loads.

| | |
|---|---|
| Technical | `MetaSink` and `MetaPixel` in `@modulerjs/integration-analytics-meta`, behind `ConsentGuardSink`; hashed email and phone per Meta spec. |
| Security | Access token in env; category-sensitive data (e.g. health or skin answers a store collects) never sent. |
| Priority | Must |
| Depends on | US-10, US-13 |

### US-31 – Conversion components in the storefront kit

As a store developer, I want unstyled, tested components for the proven conversion patterns, so that every store's product page and funnel follow the playbook and only the styling and copy change.

**Acceptance criteria**

- Given a product page built from the kit, then it can show, in the playbook's order: benefit H1, hero media, price with compare-at price and the Omnibus 30-day lowest price, variant picker, sticky add-to-cart bar on mobile, photo-review strip right below the buy area, benefits block, how-to steps, before/after pair, FAQ block (with FAQ markup), guarantee reminder and closing call to action; each block is optional and ordered by the store's view.
- Given the buy area, then a trust bar (payment methods, returns, secure checkout), the delivery estimate (US-18) and the shipping and returns reminder render right above the button.
- Given a bundle or volume tiers (US-06), then a mini-bundle upsell near the price and a "buy more, save more" grid render with the saving explained.
- Given a store, then a bundle landing page template exists for warm traffic (email, SMS, retargeting), separate from the main product page, with no navigation leaks.
- Given an order, then the confirmation page shows the status page link (US-19), how-to content for the products bought and one logical next product.
- Given the email capture component, then it shows only with a store-defined benefit (discount or guide), records consent before sending to the marketing tool, appears at most once per visitor per 30 days (a store setting), and never on checkout.
- Given any component, then breadcrumbs and related products are available, and all meet the US-08 performance budget and WCAG 2.2 AA.

| | |
|---|---|
| Technical | React server and client components with no styling opinion; store views compose them; a quiz component is not in Moduler (a store builds it in its views if it truly helps the choice). |
| Security | No third-party widget loads before consent; email capture is rate-limited. |
| Priority | Must |
| Depends on | US-08, US-18, US-28 |

### US-32 – Online withdrawal function

As a customer, I want to withdraw from my order online in two steps during the withdrawal period, so that I can use my legal right without writing to the store, as EU law requires.

**Acceptance criteria**

- Given an order within its withdrawal period (from the order until 14 days after delivery, or the store's longer window), then a function labelled "Withdraw from contract here" (localised, with the exact wording a member state prescribes) is available on the order status page, in the account's order history, in every order email and in the footer, for guest orders too (order number and email, or the signed link). It stays available for the whole period.
- Given the function, then the customer gives or confirms only their name, the order (all items by default, or chosen items) and the email for the confirmation; a second step shows one button labelled "Confirm withdrawal" (localised), with no other content, pre-ticked box or bundled consent.
- Given a confirmed statement, then a `withdrawal_statement` is stored and an acknowledgement is emailed within 5 minutes (US-25), with the content of the statement and the date and time it was submitted.
- Given an order not yet SHIPPED, then the withdrawal cancels it through US-20 (supplier order cancelled or queued, payment refunded); given a SHIPPED or DELIVERED order, then a return is opened through US-20 and the acknowledgement carries the return instructions. The refund is issued within 14 days of the statement and may wait until the goods, or proof of their dispatch, are received.
- Given the period has ended, then the function is no longer offered, and an old link explains why and points to the contact page.
- Given a statement, then `order.withdrawn` is emitted; the commission is reversed when the refund is issued (US-20).

One online function covers cancelling and returning within the period, and is open to guests. It has two steps and reuses cancellation and returns (US-20).

| | |
|---|---|
| Technical | `Withdrawals` and store API routes; `WithdrawalPage` kit component with store-supplied labels; reuses `OrderChanges`. A partial withdrawal before dispatch goes to an operator, because suppliers cancel whole orders. Exceptions to the right (for example a sealed hygiene product unsealed after delivery) are the store's to state before purchase; the statement is still accepted and the operator settles it on receipt. |
| Security | Lookup needs order number and email, or a signed token; a wrong pair gets a neutral message (no order enumeration); rate-limited. The statement is kept for the order's legal retention as proof. |
| Priority | Must |
| Depends on | US-19, US-20, US-25 |

### US-33 – Admin interface: Medusa screens and Moduler extensions

As an operator, I want one admin where I manage orders, products, customers, reviews, the supplier, affiliates and reports, so that running a store never needs database access or a second back office.

**Acceptance criteria**

- Given Medusa's built-in admin, then the operator can manage, with no Moduler code:
  - orders: list and filters, detail, fulfilment, cancellations, returns, exchanges, claims, order edits, refunds;
  - products: products, variants, options, prices and quantity tiers, inventory, categories, collections, tags, images;
  - customers and customer groups;
  - promotions, campaigns and price lists;
  - settings: regions, tax, currencies, sales channels, shipping options, store details;
  - users: invitations, profiles and second factor (US-03), publishable and secret API keys.
- Given Moduler's admin extensions (widgets and pages in the plugin), then the operator also has:
  - supplier manual queue and on-demand rate and catalog sync (US-15, US-18, US-36);
  - supplier status and tracking on the order detail page (US-19);
  - product safety information and claim approval on the product page (US-07);
  - review moderation (US-28);
  - affiliates, creator codes, commission report and payouts marked paid (US-22, US-34);
  - automated affiliate payout runs (US-43);
  - subscriptions and their renewals, and the intervals of each product on its page (US-44);
  - issued single-use coupons (US-21);
  - withdrawal statements on the order detail page (US-32);
  - unit economics and daily P&L (US-39);
  - outgoing webhook endpoints and their delivery log (US-41).
- Given any operator task described in this backlog, then it is reachable from the admin.
- Given a change made through a Moduler extension (claim approved, review moderated, queue order placed by hand, commission paid, webhook endpoint edited), then who did it and when is recorded.

The admin is Medusa's dashboard plus Moduler's extensions, so upgrades come with Medusa.

| | |
|---|---|
| Technical | Medusa admin dashboard (React + Vite); Moduler extensions are React + TypeScript components bundled by Medusa's Vite build, with no Next.js: admin widgets (injected into Medusa pages) and admin routes (new pages) shipped in `@modulerjs/medusa-plugin`; Moduler adds no separate admin app. |
| Security | Admin users only, second factor required (US-03); admin API routes check the authenticated admin user; personal data shown only where the task needs it. |
| Priority | Must |
| Depends on | US-03 |

### US-34 – Commission ledger and monthly report

As an operator, I want commissions computed per order and approved after the return window, so that we pay creators the right amount once.

**Acceptance criteria**

- Given an attributed order, then a commission entry is created PENDING on the net amount (after discounts, excluding VAT and shipping).
- Given the return window has passed without a refund, then the entry becomes APPROVED; given a refund, then it is reduced or VOIDED.
- Given the monthly report, then approved commissions per affiliate are listed and exportable as CSV; marking them PAID stores the date and reference.

| | |
|---|---|
| Technical | `commission_entry` table, scheduled approval job, admin page. |
| Security | Payouts are made outside the system unless automated payouts (US-43) are enabled. |
| Priority | Should |
| Depends on | US-20, US-22 |

### US-35 – Umami funnels, revenue and replays (replays after consent)

As an operator, I want funnels, journeys, revenue and attribution reports, plus session replays when the visitor allows it, so that I can fix the funnel without a second analytics tool.

**Acceptance criteria**

- Given the purchase funnel (product view, add to cart, checkout start, purchase), then Umami's funnel and journey reports show drop-off per step and per UTM source.
- Given `purchase` events with order value, then Umami's revenue and attribution reports show revenue per source, with no order id or personal data.
- Given analytics consent, then session replay records with every input masked; without consent it never loads.

| | |
|---|---|
| Technical | Umami self-hosted (funnels, journeys, retention, revenue, attribution and replays); one website id per store. Replays and their strict masking are switched on in Umami's own settings. |
| Security | Replay is beyond the audience-measurement exemption, so it is consent-gated; input masking at the strictest level. |
| Priority | Should |
| Depends on | US-10, US-27 |

### US-36 – Supplier catalog mapping, stock and cost

As an operator, I want supplier SKUs mapped to our variants with stock and cost, so that we don't sell what can't ship or below margin.

**Acceptance criteria**

- Given an adapter that can fetch its catalog, then stock and cost sync on a schedule; otherwise the operator edits them or imports a CSV.
- Given stock at 0, then the variant shows out of stock within one sync cycle.
- Given a cost change that breaks the configured margin floor, then the operator is alerted and prices are not changed automatically.

| | |
|---|---|
| Technical | `supplier_product` maps each variant to its supplier SKU; `CatalogSync`, run hourly. |
| Security | None specific. |
| Priority | Should |
| Depends on | US-06, US-14 |

### US-37 – Optional customer account

As a returning customer, I want an optional account with order history and reorder, so that buying again takes seconds.

**Acceptance criteria**

- Given a guest order, then the customer can create an account afterwards and see past orders linked to the same verified email.

| | |
|---|---|
| Technical | Magic link only: customers have no password. Saved cards and one-click buying build on the account (US-40). |
| Security | No account enumeration on sign-up or reset. |
| Priority | Should |
| Depends on | US-11 |

### US-38 – Second market in a store (e.g. Belgium)

As a shopper in a second country, I want local VAT, language and payment methods, so that I buy like a local.

**Acceptance criteria**

- Given a new region in config, then VAT, currency, locale and local methods (e.g. Bancontact) work with no code change.

| | |
|---|---|
| Technical | – |
| Security | – |
| Priority | Should |
| Depends on | US-05, US-12 |

### US-39 – Unit economics and daily P&L report

As an operator, I want each product's contribution margin and break-even ROAS and a daily P&L, so that budget decisions rest on contribution profit, not on how a campaign feels.

**Acceptance criteria**

- Given a variant or bundle, then the admin shows price excl. VAT, COGS (supplier cost from US-36 + average shipping cost from US-18 rates), payment fees, return allowance, contribution margin before ads, break-even ROAS (AOV / margin) and break-even CPA.
- Given a target profit per order set by the store, then the target ROAS is shown beside break-even.
- Given a day, then the report shows revenue, COGS, shipping, payment fees, refunds, ad spend per channel (manual entry or CSV import), MER (revenue / total ad spend) and contribution profit, with a free-text "cause" note per day.
- Given a supplier cost or rate change that pushes break-even ROAS above the store's alert threshold (default 2.5), then the operator is alerted.
- Given an export request, then the daily and per-product tables download as CSV for the store's spreadsheet dashboard.

| | |
|---|---|
| Technical | Admin page; the P&L is computed on request, never stored, and a scheduled job checks the alert threshold; supplier costs are copied on each supplier order, so past days do not change; ad-platform APIs (Meta Marketing API) for spend can feed the same import. |
| Security | Admin only; no personal data in the report. |
| Priority | Should |
| Depends on | US-18, US-36 |

### US-40 – Saved cards and one-click buy

As a returning customer with an account, I want to pay with a card I saved before in one click, so that buying again takes seconds, as on Amazon.

**Acceptance criteria**

- Given a signed-in customer at checkout, then an unticked option "Save this card for my next orders" is shown; when ticked, the card is saved at Stripe under the customer's Medusa account holder, and nothing but Stripe's ids is stored by Moduler.
- Given a customer with a saved card and a default address, then the product page, the account's "Buy again" and reorder links show "Buy now in one click": one tap opens a summary (items, address, shipping method and price, total, card brand and last 4 digits) with one button labelled "Order and pay" (localised; EU law requires the order button to state the obligation to pay), which places the order.
- Given Strong Customer Authentication is requested, then the 3-D Secure challenge shows in place; on failure, the cart stays open and the customer continues in the normal checkout.
- Given a click, then exactly one order is created (idempotency key), through the same order workflow, events and emails as a normal checkout.
- Given the account page, then the customer sees saved cards (brand, last 4, expiry) and can remove any; removing detaches it at Stripe.
- Given a guest, then no card is saved; Apple Pay, Google Pay, PayPal and Stripe Link stay the fast path.
- Given a reorder link in an email, then it opens the summary only once the customer is signed in (a magic link is allowed); an email link never pays by itself.

One-click payments are always customer-initiated: the customer clicks. Charging a saved card without a click (automatic refills) is a merchant-initiated payment and belongs to subscriptions (US-44), with its own mandate. Saved cards are opt-in and stored only at Stripe.

| | |
|---|---|
| Technical | Medusa Payment Module account holders and the Stripe provider's saved payment methods (`setup_future_usage` on the payment session, `listPaymentMethods`); store API routes to list and remove saved methods behind customer authentication; `OneClickBuy` kit component; `SavedCards`, `AccountCarts` and `CardPayments` services. The cart is the idempotency key. |
| Security | Card data stays at Stripe; endpoints require customer authentication and check the account holder belongs to the customer; a session older than 30 days asks to sign in again before a one-click payment. |
| Priority | Should |
| Depends on | US-12, US-37 |

### US-41 – Outgoing webhooks for CRMs and other tools

As an operator, I want to send chosen commerce events to any HTTPS endpoint, so that a CRM or an automation tool (for example HubSpot, Brevo, n8n or Zapier) can use them without a Moduler code change.

**Acceptance criteria**

- Given the admin, then the operator creates an endpoint with an HTTPS URL, the event types it receives (from the US-13 schema), and a purpose: OPERATIONS (order and fulfilment events) or MARKETING (behaviour and profile events).
- Given an event in the outbox, then each subscribed endpoint receives one POST with a versioned JSON payload, the `event_id`, and a signature header (HMAC-SHA256 over timestamp and body, secret per endpoint), so the receiver can verify it and drop duplicates.
- Given an endpoint with purpose MARKETING, then events reach it only for subjects with marketing consent (through `ConsentGuardSink`).
- Given a non-2xx response or a timeout (10 s), then delivery retries with exponential backoff for 24 hours, then is marked FAILED; after 50 consecutive failures the endpoint is disabled and the operator alerted.
- Given the admin, then the operator sees each endpoint's delivery log (status, attempts, response code), can resend a failed delivery, send a test event and rotate the secret.
- Given a payload, then it holds only the event's allow-listed properties; an endpoint gets email and name only when its event type needs them and its purpose allows it.

One generic, signed webhook sink on the event pipeline serves every external CRM or tool. Dittofeed is the marketing tool Moduler has an integration for.

| | |
|---|---|
| Technical | `OutgoingWebhookSink` implements `EventSink` and reuses the outbox, `event_delivery` and dispatcher (US-13); `webhook_endpoint` table; secrets encrypted at rest. Dittofeed has its integration (US-24); webhooks serve any other tool. |
| Security | HTTPS only; destinations resolving to private or local addresses are refused (no server-side request forgery); each new endpoint is a new data recipient and is listed in the store's privacy policy; secrets never shown again after creation. |
| Priority | Should |
| Depends on | US-10, US-13 |

### US-42 – Further API supplier adapters

As the platform, I want more supplier adapters as separate packages, so that a store can replace its supplier, or a new store can use a different one, without a Moduler release.

**Acceptance criteria**

- Passes the US-14 contract suite; installed as its own package; switching the store's `adapter_key` needs no Moduler release.

| | |
|---|---|
| Technical | – |
| Security | – |
| Priority | Could |
| Depends on | US-14, US-16 |

### US-43 – Affiliate portal and automated payouts

As an affiliate, I want my approved commissions paid automatically to my PayPal or Stripe account, so that I get paid on time without chasing the store.

**Acceptance criteria**

- Given an affiliate signed in to the portal, then they see their codes, link, commissions by status and payout history, and choose one payout method: PayPal (PayPal email) or Stripe (Stripe-hosted onboarding of a connected account).
- Given the store's payout schedule (default monthly) and minimum amount, when a payout run starts, then each affiliate's APPROVED commissions (US-34) are grouped into one payout per currency; amounts below the minimum roll over to the next run.
- Given a payout run, then the operator approves it in the admin before any money leaves; a store may switch to fully automatic runs in its settings.
- Given an approved run, then each payout is sent through the affiliate's chosen provider with an idempotency key, so a retry never pays twice.
- Given the provider confirms a payout, then its commissions become PAID with the date and provider reference; given a payout that fails, is returned or stays unclaimed, then its commissions go back to APPROVED and the operator is alerted with the reason.
- Given an affiliate without a completed payout method, then nothing is sent, the balance is kept and the affiliate is asked by email to complete it.
- Given a refund after a commission was PAID, then the reversed amount is deducted from the next payout.
- Given a store that needs another payout provider, then it is added as a new implementation of the interface, with no change to the commission ledger or the portal.

One `AffiliatePayoutGateway` interface has two implementations, PayPal Payouts and Stripe Connect. The commission ledger (US-34) is the only source of what is owed.

| | |
|---|---|
| Technical | `AffiliatePayoutGateway` port (onboard, send, getStatus, verifyWebhook) with `PayPalPayoutsGateway` (batch payouts, through the client of `@modulerjs/integration-payment-paypal`) and `StripeConnectGateway` (connected accounts and transfers); `affiliate_payout` table; `AffiliatePayouts` service and scheduled jobs; provider webhooks through the `inbound_webhook` inbox (US-19); providers enabled in store config. PayPal Payouts and Stripe Connect must each be activated on the store's own account. |
| Security | No bank or identity data in Moduler: only the PayPal email or Stripe account id is stored, and Stripe runs its own identity checks; portal sign-in by magic link, and an affiliate sees only their own data; changing the payout method needs a new sign-in and is notified by email; webhook signatures verified; who approved each run is recorded. |
| Priority | Could |
| Depends on | US-34 |

### US-44 – Subscriptions: automatic orders and charging

As a returning customer, I want to subscribe to a product and have it ordered and charged automatically at the interval I choose, so that I never run out.

**Acceptance criteria**

- Given a product with subscription intervals, chosen in days for this product in the admin or the catalog file (e.g. 14, 30 or 45), then the product page offers a one-time purchase or a subscription at one of them, with an optional subscriber discount; the subscription is never pre-selected. A product without intervals has no subscription.
- Given a customer who subscribes, then they are signed in to an account, see the price, interval, next charge date and how to cancel, and give explicit agreement to future automatic charges; the first order is paid at checkout and the card is saved at Stripe for later charges.
- Given a renewal date, then the saved card is charged without any customer action and one normal order is created, following the same routing, events, status page and emails as any other order.
- Given a renewal job that runs twice or is retried, then there is exactly one charge and one order per subscription and renewal date.
- Given an upcoming renewal, then the customer is emailed before the charge (default 3 days) with the items, amount and date, and links to skip, change or cancel.
- Given a failed charge, then it is retried on the store's schedule (default 3 attempts over 7 days) and the customer is emailed a link to update the card; if the bank asks for authentication, the link opens the 3-D Secure confirmation. After the last failure the subscription is paused, with no order created.
- Given an item out of stock at renewal, then nothing is charged, the renewal is postponed and the customer and operator are told.
- Given the account page, then the customer can change the interval, quantity, address or card, skip a renewal, pause, or cancel online in a few clicks; a cancellation stops all future charges and is confirmed by email.
- Given an interval that the store removes from a product, or a product no longer sold by subscription, then each customer who has it receives one more delivery and the subscription ends by itself. The notice says that this delivery is the last one, and nothing is charged after it, even if the store offers the interval again. A customer who chooses an interval still offered keeps the subscription.
- Given a change in price or shipping cost, then the customer is told before the next renewal and can cancel first; the new amount is never charged without that notice.

Moduler owns the schedule and creates a Medusa order at each renewal, charging the saved card through Stripe as a merchant-initiated payment with its own mandate, separate from the one-click consent (US-40). Each renewal goes through stock, shipping and supplier routing like any other order. Subscriptions are paid by card through Stripe only.

| | |
|---|---|
| Technical | `subscriptions` module with the `subscription` and `subscription_renewal` tables; intervals of a product in its Medusa metadata (`subscription_intervals_days`); `Subscriptions` and `SubscriptionRenewals` services, run by a job every 30 minutes; Stripe off-session payments on the card saved with `setup_future_usage`: money is held, then captured with the order; one renewal per subscription and date; shipping priced from local rates (US-18); events `subscription.created`, `subscription.renewed`, `subscription.payment_failed`, `subscription.paused` and `subscription.cancelled` added to the schema (US-13). |
| Security | Card data stays at Stripe; the mandate (text, version, date) is stored as proof; endpoints check the subscription belongs to the signed-in customer; email links never change or cancel without a valid signed token or sign-in; the intervals are checked on the server, and each one is longer than the notice before a charge; renewal notice and online cancellation rules for each market to confirm with counsel. |
| Priority | Could |
| Depends on | US-12, US-17, US-25, US-40 |

### US-45 – Languages

As a shopper or an operator, I want every text of the store in my language, so that I understand what I buy, sign and manage.

**Acceptance criteria**

- Given a language of the store, then the interface, the emails and the operators' screens are written in it, with its plural forms and its way of writing dates and amounts.
- Given a visitor who chooses a language, when they come back, then the store opens in it.
- Given a language whose script goes from right to left, then the page is laid out from right to left.
- Given a language where a text, a value or a plural form is missing, when the tests run, then they fail and name it.
- Given the online withdrawal and order buttons, then they carry the words of the law in that language.

| | |
|---|---|
| Technical | `@modulerjs/languages`, one folder per language, with separate entry points for the interface, emails and admin, so that a browser loads only one language of what it shows. Plural forms through `Intl.PluralRules`. English, French, Spanish and German first; then Italian, Portuguese, Simplified Chinese, Japanese, Arabic, Russian, Dutch, Korean, Turkish, Polish, Hindi, Swedish, Indonesian, Thai, Vietnamese and Ukrainian. |
| Security | Values in email texts are escaped; the language cookie holds a language and nothing about the person. |
| Priority | Must |
| Depends on | US-05, US-25, US-33 |

### US-46 – Integrations

As a store developer, I want each outside service in its own package, so that my store installs only what it uses and I can add a service without changing Moduler.

**Acceptance criteria**

- Given an integration that the store lists, then each of its settings is a `STORE_…` variable, checked at start.
- Given an integration that `.env` does not name, then it is not started, its secrets are not required and its addresses stay blocked.
- Given an integration that `.env` names and the store did not install, then the backend does not start and says which ones are installed.
- Given several analytics tools, then they run together, and each one gets the same event id.
- Given Google Ads, then its tag loads only after marketing consent, states that consent to Google, and counts each purchase once with its value.
- Given a service of the store's own, then its developer adds it with files of the store only.

| | |
|---|---|
| Technical | `defineIntegration` in `@modulerjs/config`; one package per service with the entries `.`, `./server` and `./browser`. First ones: SMTP and Dittofeed (email), Dittofeed (marketing), Umami, Meta and Google Ads (analytics), PayPal (payment). |
| Security | Secrets are named by the integration and read by the backend only; `forBrowser` lists what the browser sees; the security policy allows only the addresses of the integrations in use; consent is enforced by Moduler. |
| Priority | Must |
| Depends on | US-01, US-10, US-12, US-13, US-25 |

### US-47 – Deployment

As an operator, I want one command to open, change and update a store on my server, so that I do not need to know Docker and cannot lose a store by mistake.

**Acceptance criteria**

- Given a server with a `.env`, when the operator deploys, then the store starts with it; the database is kept, or created and filled from a backup, or with its first settings and operator.
- Given a store, when the operator changes its configuration, then only `.env` changes and the data stays.
- Given a new store, then the command asks for what it needs and starts it, with sample products if wanted.
- Given a server that already has a store, when a new one is created, then nothing is deleted before a backup is made and the address of the old store is typed.
- Given environment variables instead of a person, then every choice can be made without a question, and a missing one stops the command before any change.
- Given an update that fails, then the previous version runs again by itself.
- Given a change on the main branch, then GitHub tests it, builds its images and updates the server, if the store wants it.

| | |
|---|---|
| Technical | `@modulerjs/cli`, without any dependency; `Store` holds the steps, `Stack` the calls to Docker Compose; the backup image does what touches the databases; one release is one commit, which is also the tag of its images. |
| Security | `.env` and the backups are readable by their owner only; the operator's password is never written nor passed as an argument; no shell reads an answer; the key of GitHub can only send the id of a commit; the server's key is pinned. |
| Priority | Should |
| Depends on | US-01, US-05, US-46 |

### US-48 – Cache of the catalog

As an operator, I want the backend to remember the catalog, so that a large store stays fast.

**Acceptance criteria**

- Given the default settings, then the backend keeps nothing.
- Given the cache turned on, then only products with their displayed prices, categories and regions are kept, for the time the operator sets.
- Given a cart, a stock level, a payment, an order, a customer or the rights of an operator, then it is never kept.
- Given a change of a product, a price, a sale, a category, a region or a translation, then the next answer shows it.
- Given a product that did not exist, when it is published, then its page opens at once.

| | |
|---|---|
| Technical | Settings `cache.catalog` and `cache.catalogSeconds`; Medusa's caching module and its flag, with a provider that refuses what is not in a list. |
| Security | The list is an allow-list: a new kind of data in Medusa stays out of the cache. |
| Priority | Could |
| Depends on | US-01 |

### US-49 – Settings in the admin

As an operator, I want to change the settings of my store in its admin, so that I need neither a developer nor a new version.

**Acceptance criteria**

- Given a new store, then the database holds every setting: the answers of the deployment, and the defaults of Moduler for the rest.
- Given an update that adds a setting, then the store gets it with its default, and the values it had stay.
- Given a changed setting, then the storefront, its legal pages, the backend and the jobs use it without a restart.
- Given a wrong value, then nothing is saved and the message names the setting.
- Given a setting that was changed, then one click gives its default back.
- Given a backend that stops for a moment, then the pages of the storefront still open.
- Given subscriptions or one-click buy without Stripe, then their switch is locked and says why.
- Given subscriptions turned off, then each subscriber gets one last delivery, announced by email. Given affiliates turned off, then no new commission is earned and those earned are paid.

| | |
|---|---|
| Technical | Module `settings` with the table `store_setting`; schema, defaults and checks in `@modulerjs/config`; `SettingsDesk` for the admin, `LiveConfig` in the storefront kit; `runtime.ts` builds the services again after a change. |
| Security | Settings hold no secret; the storefront gets the settings of a list; the logs name what was changed and by whom, not the values. |
| Priority | Must |
| Depends on | US-02, US-14 |

### US-50 – Logs of the admin

As an owner, I want to know who changed what and who signed in, so that I can find a mistake or an intrusion.

**Acceptance criteria**

- Given a change in a screen of Moduler or of Medusa, then the activity log says who, when, what and on what; one that the role refuses is there too.
- Given a sign-in or a failed attempt of an operator, a customer or an affiliate, then the log of sign-ins has its email, address and browser.
- Given a value about a person, then the log holds the name of the field, not the value.
- Given a row of a log, then nobody can change it.
- Given the periods of the settings, a year and 6 months by default, then older rows are deleted every night.

| | |
|---|---|
| Technical | Module `logs` with `audit_log` and `auth_log`; one middleware on `/admin`; `ActivityLog`; settings `retention.auditLogDays` and `retention.authLogDays`. |
| Security | A trigger refuses updates; only owners read the logs; an erasure deletes the sign-ins of a customer. |
| Priority | Must |
| Depends on | US-49 |

### US-51 – Accounts and roles

As an owner, I want to give each person of my team what they need, so that nobody can change by mistake what is not their work.

**Acceptance criteria**

- Given the roles, then an owner does everything, a manager everything except accounts, settings and suppliers, and support handles orders and customers only.
- Given the accounts that exist before this version, then they are all owners.
- Given an invitation, then the person receives an email, chooses a password and gets the role that was chosen for them.
- Given a role that changes or an account that is removed, then the next request follows it.
- Given the last owner, then their role cannot be lowered and their account cannot be removed.
- Given a route that no rule names, then only owners reach it.

| | |
|---|---|
| Technical | Module `accounts`, `services/accounts/permissions.ts`, a guard on every admin route; `npm run operator` creates an owner from the server. |
| Security | The server decides, not the menu; an invitation only works for its email; a second factor stays required. |
| Priority | Must |
| Depends on | US-50 |

### US-52 – Protection against repeated attempts

As an operator, I want the attempts to guess a password to become slow, so that they do not succeed and never keep me out.

**Acceptance criteria**

- Given 5 failures from an address, then each next attempt waits, from 5 seconds up to 15 minutes, and the page says how long.
- Given failures on one email from many addresses, then the answers are slower, by 10 seconds at most, and the right password still works.
- Given an hour without a failure, or a success, then the count starts again.
- Given many sign-in links asked for one email, then the next ones wait.
- Given an email that has no account, then the answers and the delays are the same.

| | |
|---|---|
| Technical | `SignInGuard`, table `sign_in_throttle`; it covers the password, the second factor, the links of customers and affiliates, and the search of an order. |
| Security | The table holds keyed hashes; an IPv6 network counts as one address; no account is ever locked. |
| Priority | Must |
| Depends on | US-03 |

### US-53 – Invoices and credit notes

As an operator, I want numbered invoices, so that my accounts follow the law without another tool.

**Acceptance criteria**

- Given an order, then its invoice is a PDF attached to the confirmation, and on the page of the order.
- Given a refund or a cancellation, then a credit note is issued and sent with its email.
- Given two orders at the same time, then the numbers follow each other without a gap or a double, per calendar year, in one series for invoices and one for credit notes.
- Given an invoice that was issued, then nothing can change it; an operator corrects it with a credit note, up to what is left of it.
- Given a period, then the VAT is added up per country, rate and currency, and exported as CSV.

| | |
|---|---|
| Technical | Module `invoices`; `Invoices` and `invoice-pdf.ts` with PDFKit; job `issue-invoices` for what a crash left; settings `invoices.timeZone` and `invoices.notes`. |
| Security | A trigger refuses updates; the customer reads a document only through their signed link; the CSV is safe to open in a spreadsheet. |
| Priority | Must |
| Depends on | US-49 |

### US-54 – Disputes

As an operator, I want to know at once that a payment is contested, so that I answer in time and do not pay a commission for nothing.

**Acceptance criteria**

- Given a dispute at Stripe or PayPal, then the operators are alerted with the amount and the last day to answer, and again during the last 3 days.
- Given an open dispute, then the commission of the order is held; it is released when the store wins and cancelled when it loses.
- Given the same message twice, or an old one after a new one, then nothing changes.
- Given a result that never came, then an operator records it.

| | |
|---|---|
| Technical | Module `disputes`, port `DisputeProvider` with one adapter for Stripe and one for PayPal; job `remind-disputes`; `commission_entry.is_held`. |
| Security | Signatures are verified, then the message goes through the inbox; no evidence of the customer is stored. |
| Priority | Must |
| Depends on | US-12, US-50 |

### US-55 – Addresses and search engines

As an operator, I want to keep my place in search engines when I change an address, and to choose what they show.

**Acceptance criteria**

- Given the address of a product, a category or a page that changes, then the old one leads to the new one with a 301, in one step whatever the number of changes.
- Given an address used again by something else, then it opens that one.
- Given a title and a description for search engines, then they replace those of the page there, and only there.
- Given a page in some languages, then the sitemap and the page name these ones only.

| | |
|---|---|
| Technical | Modules `redirects` and `seo`; the proxy of the storefront reads the list every 30 seconds; subscribers and a nightly job record the addresses. |
| Security | The list names no draft; a redirect stays in the store. |
| Priority | Should |
| Depends on | US-08 |

### US-56 – Media library

As an operator, I want one place for the pictures of my pages, so that I can use them again and describe them once.

**Acceptance criteria**

- Given a JPEG, PNG or WebP file, then it is encoded again without its metadata and added with its size.
- Given a picture, then it has a description in each language, which pages use by default.
- Given a picture that a page uses, then the library says which one, and refuses to delete it.

| | |
|---|---|
| Technical | Module `media`; `MediaLibrary` on Medusa's file storage; `lib/photo.ts`, shared with the reviews. |
| Security | The type comes from the content, not from the name; the size and the number of pixels are limited. |
| Priority | Should |
| Depends on | US-51 |

### US-57 – Themes

As a store developer, I want the design apart from the logic, so that I can change it and still receive the updates.

**Acceptance criteria**

- Given a theme, then the compiler says what is missing.
- Given another theme, then one import and one stylesheet change it, and the page files stay the same.
- Given a product or a category, then the theme chooses its layout.
- Given the checkout, then it has the logo, the colours and the fonts of the theme, and nothing else of it.
- Given a minor version of Moduler, then a theme keeps working.

| | |
|---|---|
| Technical | `@modulerjs/theme`; the contract is `Theme`, `defineTheme` and `THEME_TOKENS` in `@modulerjs/storefront-kit/theme`; one test suite for every theme. |
| Security | A theme receives no secret; `config` stays on the server. |
| Priority | Should |
| Depends on | US-08, US-11 |

### US-58 – Page editor

As an operator, I want to write the pages and the blog of my store in its admin, so that I do not wait for a deployment.

**Acceptance criteria**

- Given a new article that is published, then it shows on the blog page, on the home page and among the suggestions, at once.
- Given a legal page, then it shows in the footer; when it is chosen as the terms of sale, the checkout links to it.
- Given a store whose editor is empty, then the files of the store show.
- Given a main picture, then it is also the picture shown when the page is shared or suggested.
- Given two people who edit the same page, then the second one is told, and nothing is lost.
- Given a draft, then no visitor and no list names it.

| | |
|---|---|
| Technical | Module `pages`; `PageLibrary` in the storefront kit joins the pages of the editor and the files; `config/src/pages.ts` has the roles and the rules of an address. |
| Security | Plain Markdown only: no HTML, no code, no picture from outside, safe links only. |
| Priority | Should |
| Depends on | US-55, US-56, US-57 |
