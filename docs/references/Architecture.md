# Moduler – Architecture

## Informations

![Class diagram](../images/class-diagram.png)

### Languages

| Language | Where |
|---|---|
| TypeScript | Medusa plugin, storefront kit, provider packages, starter apps |
| TSX (React) | Admin extensions and storefront components |
| MDX | Store pages and guides |
| CSS | Design tokens of the starter storefront |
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
| Storefront: catalog and pages | Internal | Calls us | Medusa store API from Next.js server components; publishable API key |
| Storefront: cart, checkout, account | Internal | Calls us | Medusa store API from server actions and route handlers; publishable key + cart id, customer session once signed in |
| Storefront: events, consent, email capture, delivery estimate, attribution, order status, reviews, withdrawal, one-click buy, subscriptions, affiliate portal, privacy | Internal | Calls us | Moduler API routes through the storefront kit; publishable key, signed tokens for order links, customer or affiliate session where an account is needed |
| Admin | Internal | Calls us | Medusa and Moduler admin API routes from the operator's browser; admin session with strong password and second factor (TOTP) |
| Stripe | Third party | Both | Payment Element in the browser (publishable key); Stripe API from the backend (secret key), including Connect for affiliate payouts; signed webhooks |
| PayPal | Third party | Both | JS SDK buttons in the browser (client id); REST Orders API and Payouts from the backend (secret); verified webhooks |
| Supplier | Third party | Both | Supplier API through the store's adapter (API key); callbacks with a signature or token |
| Dittofeed | Third party (self-hosted) | Called by us | Events from the outbox, transactional messages and hourly reading of opt-outs from the backend; write key |
| Umami | Third party (self-hosted) | Called by us | Browser script; website id |
| Meta | Third party | Called by us | Browser Pixel and server Conversions API, with marketing consent; access token in the backend |
| Other CRM or tools | Third party | Called by us | Outgoing HTTPS webhooks; HMAC signature, one secret per endpoint |

### Security

| Boundary | Between | Main controls |
|---|---|---|
| TB1 | Public internet and storefront / store API | Server-side allow-list validation, rate limits, CORS limited to the store's domain. Order status needs a signed expiring link (HMAC) or order number + email. No answer reveals whether an order, email or code exists |
| TB2 | Supplier and order data | Adapter receives only fulfilment fields. Callbacks checked by signature or token (constant-time compare) or IP allow-list, then processed exactly once through an inbox |
| TB3 | Events and marketing tools and store backend | Meta and marketing webhooks receive events only with marketing consent (`ConsentGuardSink`); Dittofeed only for profiles with an email. Webhooks are HTTPS only, signed per endpoint, never sent to private or local addresses |
| TB4 | Payment providers and store backend | Card data never reaches the server. Webhook signatures verified, then processed exactly once through the same inbox |

### Modules

#### Class

| Module | Role | Main classes |
|---|---|---|
| Product information | Safety information and approved claims | `ProductSafetyInfo`, `ApprovedClaim`, `SafetyInfoService`, `CatalogImportWorkflow` |
| Supply | Supplier orders, stages, shipments, shipping rates, supplier catalog | `SupplierOrder`, `OrderRoutingWorkflow`, `OrderStatusSyncWorkflow`, `OrderStatusService`, `SupplierGateway`, `SupplierGatewayRegistry`, `SupplierOrderSnapshot`, `StatusMap`, `SupplierFulfillmentProvider`, `ShippingQuoteService`, `ShippingPricePolicy`, `FreeOverThresholdPolicy`, `ShippingRateRepository`, `ShippingRateSyncJob`, `CatalogSyncJob` |
| Orders | Withdrawal, cancellation, returns, one-click buy and subscriptions | `WithdrawalWorkflow`, `ReturnWorkflow`, `SavedPaymentMethodService`, `SubscriptionService`, `SubscriptionRenewalWorkflow` |
| Promotions and affiliates | Single-use coupons, creator codes, attribution, commissions, payouts | `CouponIssuer`, `AttributionService`, `CommissionService`, `AffiliatePayoutWorkflow`, `AffiliatePayoutGateway` |
| Events, consent, privacy | Outbox, webhook inbox, sinks, lifecycle events, consent records, export and erasure | `EventPublisher`, `EventDispatcherJob`, `SinkRegistry`, `AnalyticsSink`, `ConsentGuardSink`, `DittofeedSink`, `MetaCapiSink`, `OutgoingWebhookSink`, `WebhookEndpointService`, `WebhookInbox`, `LifecycleScheduler`, `MarketingProfileService`, `ConsentService`, `PrivacyService` |
| Reviews | Invites, reviews, photos, moderation | `Review`, `ReviewService` |
| Reporting | Unit economics and daily P&L | `UnitEconomicsService` |

### Packages

| Package | Use |
|---|---|
| Medusa | Products, carts, orders, customers and promotions; extended through a plugin, never forked |
| `@medusajs/js-sdk` | Calls Medusa's and Moduler's routes from the storefront kit |
| Medusa Stripe provider | Payments and saved cards |
| Medusa fulfillment provider interface | Shipping options and calculated prices, served from local rates |
| Medusa Auth Module | Multi-factor authentication for admin users |
| Next.js | Storefront kit and store views |
| Zod | Validates the store config at boot and incoming requests |
| PostgreSQL | Store data |
| Redis | Cache and queues |

### Patterns

| Pattern | Where | Why |
|---|---|---|
| Port + Strategy | `SupplierGateway`, `AffiliatePayoutGateway` | Makes the sandbox adapter, manual fallback and store supplier adapters interchangeable, and likewise the payout providers |
| Factory | `SupplierGatewayRegistry`, `SinkRegistry` | Picks the supplier adapter from the config, so replacing a supplier needs no Moduler release; builds the sinks from the config and the webhook endpoints created in the admin |
| Anti-corruption layer | `SupplierOrderSnapshot`, `StatusMap` | Translates supplier status codes to Moduler's stages, so no workflow or customer page depends on a supplier string; the raw status is kept for operators only |
| Strategy + Decorator | `ShippingPricePolicy`, `FreeOverThresholdPolicy` | Lets each store price shipping its own way and keeps supplier cost separate from the customer price |
| Cache (read model) | `ShippingRateRepository`, `ShippingRateSyncJob` | Checkout reads only local rates, so a supplier outage never stops a payment |
| Adapter | `ApiSupplierAdapter`, `SupplierFulfillmentProvider`, `DittofeedSink`, `MetaCapiSink`, `OutgoingWebhookSink` | Isolates third-party APIs |
| Transactional outbox + Observer | `EventPublisher`, `EventDispatcherJob`, `AnalyticsSink` | Medusa's event bus is not transactional with the database; the outbox ensures no order event is lost, fans it out to every sink, and gives each event an id that lets a sink drop a repeat |
| Inbox | `WebhookInbox` | Suppliers and payment providers may send a webhook twice; each one is recorded and processed once |
| Decorator | `ConsentGuardSink` | Keeps events from Meta and marketing webhooks without marketing consent |
| Repository | Supplier orders, shipping rates, outbox, inbox, webhook endpoints, commissions | Keeps persistence out of the workflows and lets contract tests run on in-memory fakes; the other entities use the service Medusa generates for each module |
| Workflow with compensation | `workflows/` (order routing, returns, subscription renewal) | Rolls back steps when a supplier or refund call fails mid-way |
| Composition root | `StoreConfig` | Single entry point for brand identity and adapter choices; validated at boot, fails fast |

## Structure

```
moduler/
  .github/workflows/       CI: lint, types, tests, brand check, audit, release
  .changeset/              pending version bumps and changelogs
  packages/
    config/                @moduler/config, StoreConfig schema (Zod) and event schema, shared by the plugin and the kit
    medusa-plugin/         @moduler/medusa-plugin
      src/
        modules/           one folder per module above: models, ports, services, adapters
        workflows/         catalog import, order routing, status sync, returns, withdrawal, payouts, renewals
          hooks/           steps added to Medusa workflows
        jobs/              rate, catalog, status and opt-out sync, event dispatch, lifecycle, commissions, payouts, renewals, economics alerts, retention
        subscribers/       reactions to Medusa events
        providers/         fulfillment and notification providers
        links/             links between Moduler and Medusa modules
        api/               store, admin and webhook routes
        admin/             widgets and pages (React + Vite)
    storefront-kit/        @moduler/storefront-kit
      src/
        data/              CommerceClient: catalog, cart and account helpers
        checkout/          checkout flow, payment renderers, one-click buy
        components/        unstyled components, with Storybook
        consent/           banner and ConsentManager
        tracking/          track(), Umami script and Meta Pixel
        affiliate/         affiliate link handler and portal
        mdx/               page renderer
        seo/               sitemap, robots, canonical URLs, structured data
        i18n/              neutral default texts
    payment-paypal/        @moduler/payment-paypal, PayPal payment provider for Medusa
    supplier-testkit/      @moduler/supplier-testkit, contract tests and sandbox supplier adapter
  apps/                    the starter, copied to open a store
    store.config.ts        the store's config, read by both apps
    docker-compose.yml     one stack per store
    .env.example           names of the secrets, without values
    starter-backend/       Medusa app: plugin and provider setup, seed
    starter-storefront/    Next.js app: default theme, tokens, texts, MDX pages
  e2e/                     test purchase, performance and accessibility budgets
  docs/
    README.md
    guides/                how-to guides
    references/            backlog, architecture, database
    diagrams/              PlantUML sources
    images/                rendered diagrams
```
