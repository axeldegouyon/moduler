# Moduler – Architecture

## Informations

![Class diagram](../images/class-diagram.png)

### Languages

| Language | Where |
|---|---|
| TypeScript | Medusa plugin, storefront kit, provider packages, starter |
| TSX (React) | Admin extensions and storefront components |
| MDX | Store pages |
| Shell | Database creation and backups of the starter |
| CSS | Design tokens and theme of the starter storefront |
| YAML | Docker Compose stack and CI |
| PlantUML | Diagrams |

### Users

| User | Who | What they can do |
|---|---|---|
| Shopper | Visitor who buys as a guest | Browse, buy, follow an order, withdraw, leave a review, manage privacy choices |
| Customer | Shopper with an account | Everything a shopper can do, plus see past orders, reorder, save cards, manage subscriptions |
| Operator | Person who runs the store from the admin | Manage catalog, orders, supplier queue, claims, reviews, subscriptions, affiliates, webhooks and reports. In the supplier queue, sees customer addresses only for orders in that queue |
| Affiliate | Partner who promotes the store | Share a code or a link, earn commissions, follow payouts |
| Store developer | Developer who opens a store from the starter | Set the config, seed, pages, views and supplier adapter |

## Interactions

### Actors

![Architecture](../images/architecture.png)

| Actor | Kind | Direction | Communication |
|---|---|---|---|
| Browser: cart, checkout, account, forms, events, consent | Internal | Calls the storefront | `/api/store/*`, the only API a browser uses: listed routes, same-origin requests, session and cart in `HttpOnly` cookies |
| Storefront: catalog and pages | Internal | Calls us | Medusa store API and Moduler API routes from Next.js server components, cached until the catalog changes; publishable key |
| Storefront: `/api/store/*` | Internal | Calls us | The same APIs from its route handler; publishable key + cart id, customer or affiliate session where an account is needed, signed tokens for email links |
| Backend: catalog changed | Internal | Calls the storefront | `POST /api/store/revalidate`; shared secret |
| Admin | Internal | Calls us | Medusa and Moduler admin API routes from the operator's browser; admin session with strong password and second factor (TOTP) |
| Stripe | Third party | Both | Payment Element in the browser (publishable key); Stripe API from the backend (secret key), including Connect for affiliate payouts; signed webhooks |
| PayPal | Third party | Both | JS SDK buttons in the browser (client id); REST Orders API and Payouts from the backend (secret); verified webhooks |
| Supplier | Third party | Both | Supplier API through the store's adapter (API key); callbacks with a signature or token |
| Email service | Third party | Called by us | Emails from the backend, by SMTP (user and password), through Dittofeed, or through an adapter of the store |
| Marketing tool | Third party, or self-hosted for Dittofeed | Called by us | Profiles, events from the outbox and hourly reading of opt-outs, through `MarketingGateway`; with Dittofeed, write key and admin key |
| Analytics tool | Third party, or self-hosted for Umami | Called by the browser, or by us for a server-side sink | Script loaded by a `Tracker`; with Umami, website id |
| Meta | Third party | Called by us and the browser | Browser Pixel and server Conversions API, with marketing consent; access token in the backend |
| Other CRM or tools | Third party | Called by us | Outgoing HTTPS webhooks; HMAC signature, one secret per endpoint |

### Security

| Boundary | Between | Main controls |
|---|---|---|
| TB1 | Public internet and storefront / store API | Same-origin check and allow-list of routes in the storefront, server-side validation, rate limits per visitor address. Order status needs a signed expiring link (HMAC) or order number + email. No answer reveals whether an order, email or code exists. Security headers and a content security policy on every page |
| TB2 | Supplier and order data | Adapter receives only fulfilment fields. Callbacks checked by the adapter by signature or token (constant-time compare), then processed exactly once through an inbox |
| TB3 | Events and marketing tools and store backend | Meta and marketing webhooks receive events only with marketing consent (`ConsentGuardSink`); the marketing tool only for people whose email the store has. An installed tracker or sink states the consent it needs, and Moduler enforces it. Webhooks are HTTPS only, signed per endpoint, never sent to private or local addresses |
| TB4 | Payment providers and store backend | Card data never reaches the server. Webhook signatures verified; the cart completes once, whatever the number of webhooks. Payout webhooks go through the inbox |

| Rule | Why |
|---|---|
| Customers and affiliates have no password: a signed link in an email signs them in, once | Nothing to guess, leak or reset, and the email is verified |
| Only operators have a password: 12 characters at least, and no admin screen opens without a second factor | The admin reaches every customer's data |
| Consent is checked by Moduler, not by the adapters | A new tool cannot forget it |
| No setting is a secret, and the config names the variable that holds each secret | The browser may receive a setting; a leaked config opens nothing |
| Every change made through Moduler's admin routes is logged with the operator's id, without its content | We can tell who changed what |
| The rate limiter counts in the memory of one process | A store runs one web process; a store with several puts the limit in its proxy |
| Logs hold no email, phone, address or payment data; the logger removes them | Logs are read and kept more widely than the database |

### Modules

#### Class

| Module | Role | Main classes |
|---|---|---|
| Product information | Safety information, approved claims, daily prices and translations | `ProductInfoModuleService`, `CatalogImport`, `CatalogTranslations`, `PriceHistory` |
| Supply | Supplier orders, stages, shipments, shipping rates, supplier catalog | `SupplyModuleService`, `OrderRouting`, `OrderStatusSync`, `OrderStatusService`, `ShippingQuoteService`, `SupplierSync`, `CatalogSync`, `SupplierProducts`, `SupplierGateway`, `SupplierGatewayRegistry`, `StatusMap`, `ShippingPricePolicy`, `SupplierFulfillmentProvider` |
| Orders | Capture and routing, withdrawal, cancellation, returns, one-click buy and subscriptions | `CustomerOrdersModuleService`, `OrderLifecycle`, `Withdrawals`, `OrderChanges`, `SavedCards`, `CardPayments`, `AccountCarts`, `OneClickBuy`, `Subscriptions`, `SubscriptionRenewals`, `SubscriptionNotices` |
| Promotions and affiliates | Single-use coupons, creator codes, attribution, commissions, payouts | `AffiliatesModuleService`, `CouponIssuer`, `CartCodes`, `AffiliateDesk`, `AffiliatePortal`, `AffiliatePayouts`, `AffiliatePayoutGateway` |
| Events, consent, privacy | Outbox, webhook inbox, sinks, lifecycle events, emails, consent records, export, erasure and retention | `EventsModuleService`, `EventPublisher`, `EventDispatcher`, `SinkRegistry`, `EventSink`, `ConsentGuardSink`, `MarketingSink`, `MetaCapiSink`, `OrderEmailSink`, `OutgoingWebhookSink`, `WebhookEndpoints`, `LifecycleScheduler`, `MarketingGateway`, `MarketingProfiles`, `TransactionalMailer`, `Emails`, `PrivacyService`, `DataRetention`, `OrderRetention` |
| Reviews | Invites, reviews, photos, moderation | `ReviewsModuleService`, `ReviewDesk` |
| Reporting | Unit economics and daily P&L | `ReportingModuleService`, `UnitEconomics` |

A module service holds the tables of its module and the rules on them. The classes in `services/` use them together with Medusa's modules. `runtime.ts` builds them all once from the store config.

### Packages

| Package | Use |
|---|---|
| Medusa | Products, carts, orders, customers and promotions; extended through a plugin, never forked |
| Medusa Stripe provider | Payments and saved cards |
| Medusa fulfillment provider interface | Shipping options and calculated prices, served from local rates |
| Medusa Translation Module | Product, category and option texts in each language |
| Medusa Auth Module | Multi-factor authentication for admin users |
| Next.js, React | Storefront kit and store views |
| next-mdx-remote | Store pages in MDX, limited to the approved components |
| Zod | Validates the store config at boot and incoming requests; its schema also gives the names of the `STORE_…` variables |
| Nodemailer | Sends the emails by SMTP |
| sharp | Re-encodes review photos, which removes their metadata |
| PostgreSQL | Store data |
| Redis | Cache, queues and locks |
| Playwright, axe, Lighthouse | Test purchase, accessibility and performance budgets of the starter |
| TypeDoc | Documentation site and API reference |

### Patterns

| Pattern | Where | Why |
|---|---|---|
| Port + Strategy | `SupplierGateway`, `TransactionalMailer`, `MarketingGateway`, `EventSink`, `Tracker`, `AffiliatePayoutGateway` | A store changes its supplier, email, marketing or analytics tool with one adapter and one setting, without a Moduler release |
| Factory | `SupplierGatewayRegistry`, `createMailer`, `createMarketing`, `createEventSinks`, `SinkRegistry` | Picks each adapter by the key in the config, among those of Moduler and those the store installs; `SinkRegistry` also builds the webhook endpoints created in the admin |
| Anti-corruption layer | `SupplierOrderSnapshot`, `StatusMap` | Translates supplier status codes to Moduler's stages, so no service or customer page depends on a supplier string; the raw status is kept for operators only |
| Strategy + Decorator | `ShippingPricePolicy`, `FreeOverThresholdPolicy` | Lets each store price shipping its own way and keeps supplier cost separate from the customer price |
| Cache (read model) | `ShippingQuoteService`, `SupplierSync` | Checkout reads only local rates, so a supplier outage never stops a payment |
| Adapter | `adapters/`, `SupplierFulfillmentProvider` | Isolates third-party APIs |
| Transactional outbox + Observer | `EventPublisher`, `EventDispatcher`, `EventSink` | Medusa's event bus is not transactional with the database; the outbox ensures no order event is lost, fans it out to every sink, and gives each event an id that lets a sink drop a repeat |
| Inbox | `EventsModuleService.processWebhookOnce` | Suppliers and payout providers may send a webhook twice; each one is recorded and processed once |
| Decorator | `ConsentGuardSink` | Keeps an event from every sink whose purpose the person did not accept |
| Workflow with compensation | `workflows/hooks/complete-cart.ts` | The order's outbox row is written inside Medusa's cart completion, and removed if the completion fails |
| Idempotent service + job | Routing, status sync, returns, payouts, renewals | Each step is safe to repeat and a job repeats what is not finished, so a crash or an outage at a supplier or a bank needs no rollback across systems |
| Backend for frontend | `StoreApi` | The browser never holds a key or a session token, and the backend is not on the public internet except for webhooks and the admin |
| Composition root | `runtime.ts`, `StoreConfig` | Single entry point for brand identity, adapter choices and `STORE_…` variables; validated at boot, fails fast |

## Structure

```
moduler/
  .github/workflows/       CI: lint, types, tests, brand check, audit, docs, release
  .changeset/              pending version bumps and changelogs
  packages/
    config/                @moduler/config: StoreConfig, its variables and event schemas (Zod), ports for suppliers, emails, marketing and events, status map
    medusa-plugin/         @moduler/medusa-plugin
      src/
        config/            the Medusa configuration of a store, from its config
        modules/           one folder per module above: tables, rules, migrations
        services/          one folder per area: what the routes, jobs and subscribers call
        adapters/          SMTP, Dittofeed, Meta, webhooks, PayPal and Stripe payouts, manual supplier
        providers/         fulfillment and notification providers of Medusa
        workflows/hooks/   steps added to Medusa workflows
        jobs/              routing, status, rate, catalog and opt-out sync, event dispatch, lifecycle, prices, commissions, payouts, renewals, margins, retention
        subscribers/       reactions to Medusa events
        api/               store, admin and webhook routes
        admin/             widgets and pages (React + Vite)
        lib/               signatures, encryption, public HTTPS client, CSV, logger, rate limiter
        integrations.ts    picks the email, marketing and event adapters
        runtime.ts         builds the services from the store config
      integration-tests/   the plugin in a Medusa application, over HTTP
    storefront-kit/        @moduler/storefront-kit
      src/
        data/              backend client, catalog, and StoreApi, the handler of /api/store
        client/            store and cart context, forms
        checkout/          checkout, payment renderers
        components/        unstyled components, with Storybook
        orders/            order status, withdrawal and review pages
        account/           account, sign-in, one-click buy, subscriptions
        affiliate/         affiliate links and portal
        consent/           banner and ConsentManager
        tracking/          track(), the Tracker port, Umami, Meta Pixel
        pages/, mdx/       MDX pages and the components they may use
        seo/               sitemap, robots, canonical URLs, structured data
        i18n/              neutral default texts
    payment-paypal/        @moduler/payment-paypal, PayPal payment provider for Medusa
    supplier-testkit/      @moduler/supplier-testkit, contract tests and sandbox supplier adapter
  scripts/                 brand check, local registry
  docs/
    README.md
    guides/                how-to guides
    references/            backlog, architecture, database
    diagrams/              PlantUML sources
    images/                rendered diagrams

moduler-web-template/      the starter, in its own repository, copied to open a store
  store/                   what makes the store: config, catalog, MDX pages, texts
  apps/
    backend/               Medusa app: plugin, suppliers, integrations, seed
    storefront/            Next.js app: default theme, tokens, pages, trackers
  e2e/                     test purchase, accessibility and performance budgets
  infra/                   settings passed to the apps, Caddy, Postgres, backup and uptime checks
  compose.yaml             one stack per store
  .env.example             names of the secrets, without values, and of every setting
```

### Dependencies

An arrow reads "depends on".

```
store apps -> storefront-kit -> config
           -> medusa-plugin  -> config, payment-paypal
           -> supplier, email, marketing and analytics adapters -> config
supplier-testkit -> config
```

The ports are in `@moduler/config`, so that an adapter does not depend on the plugin. Only `Tracker` is in `@moduler/storefront-kit`, because it runs in the browser.
