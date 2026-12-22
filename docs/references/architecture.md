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
| Operator | Person who runs the store from the admin | Manage catalog, orders, supplier queue, claims, reviews, affiliates and reports. In the supplier queue, sees customer addresses only for orders in that queue |
| Affiliate | Partner who promotes the store | Share a code or a link, earn commissions, follow payouts |
| Store developer | Developer who opens a store from the starter | Set the config, seed, pages, views and supplier adapter |

## Interactions

### Actors

![Architecture](../images/architecture.png)

| Actor | Kind | Direction | Communication |
|---|---|---|---|
| Storefront: catalog and pages | Internal | Calls us | Medusa store API from Next.js server components; publishable API key |
| Storefront: cart, checkout, account | Internal | Calls us | Medusa store API from server actions and route handlers; publishable key + cart id, customer session once signed in |
| Storefront: events, consent, order status, reviews, withdrawal, one-click buy, privacy | Internal | Calls us | Moduler API routes through the storefront kit; publishable key, signed tokens for order links, customer session where an account is needed |
| Admin | Internal | Calls us | Medusa admin API from the operator's browser; admin session with strong password and second factor (TOTP) |
| Stripe | Third party | Both | Payment Element in the browser (publishable key); Stripe API from the backend (secret key); signed webhooks |
| PayPal | Third party | Both | JS SDK buttons in the browser (client id); REST Orders API from the backend (secret); verified webhooks |
| Supplier | Third party | Both | Supplier API through the store's adapter (API key); callbacks with a signature or token |
| Dittofeed | Third party (self-hosted) | Called by us | Events from the outbox and transactional messages from the backend; write key |
| Umami | Third party (self-hosted) | Called by us | Browser script; website id |
| Meta | Third party | Called by us | Browser Pixel and server Conversions API, with marketing consent; access token in the backend |
| Other CRM or tools | Third party | Called by us | Outgoing HTTPS webhooks; HMAC signature, one secret per endpoint |

### Security

| Boundary | Between | Main controls |
|---|---|---|
| TB1 | Public internet and storefront / store API | Server-side allow-list validation, rate limits, CORS limited to the store's domain. Order status needs a signed expiring link (HMAC) or order number + email. No answer reveals whether an order, email or code exists |
| TB2 | Supplier and order data | Adapter receives only fulfilment fields. Callbacks checked by signature or token (constant-time compare) or IP allow-list, then processed exactly once through an inbox |
| TB3 | Events and marketing tools and store backend | No event sent without consent for its purpose (`ConsentGuardSink`). Webhooks are HTTPS only, signed per endpoint, never sent to private or local addresses |
| TB4 | Payment providers and store backend | Card data never reaches the server. Webhook signatures verified, then processed exactly once through the same inbox |

### Modules

#### Class

| Module | Role | Main classes |
|---|---|---|
| Product information | Safety information and approved claims | – |
| Supply | Supplier orders, stages, shipments, shipping rates, supplier catalog | `SupplierGateway`, `SupplierGatewayRegistry`, `SupplierOrderSnapshot`, `StatusMap`, `SupplierFulfillmentProvider`, `ShippingPricePolicy`, `FreeOverThresholdPolicy`, `ShippingRateRepository`, `ShippingRateSyncJob` |
| Orders | Withdrawal, cancellation and returns | – |
| Promotions and affiliates | Single-use coupons, creator codes, attribution, commissions | – |
| Events, consent, privacy | Outbox, sinks, consent records, export and erasure | `EventPublisher`, `EventDispatcherJob`, `AnalyticsSink`, `ConsentGuardSink`, `DittofeedSink`, `MetaCapiSink`, `OutgoingWebhookSink` |
| Reviews | Invites, reviews, photos, moderation | – |
| Reporting | Unit economics and daily P&L | – |

### Packages

| Package | Use |
|---|---|
| Medusa | Products, carts, orders, customers and promotions; extended through a plugin, never forked |
| `@medusajs/js-sdk` | Calls Medusa's and Moduler's routes from the storefront kit |
| Medusa Stripe provider | Payments and saved cards |
| Medusa fulfillment provider interface | Shipping options and calculated prices, served from local rates |
| Medusa Auth Module | Multi-factor authentication for admin users |
| Next.js | Storefront kit and store views |
| PostgreSQL | Store data |
| Redis | Cache and queues |

### Patterns

| Pattern | Where | Why |
|---|---|---|
| Port + Strategy | `SupplierGateway` | Makes the sandbox adapter, manual fallback and store supplier adapters interchangeable |
| Factory | `SupplierGatewayRegistry` | Picks the supplier adapter from the config, so replacing a supplier needs no Moduler release |
| Anti-corruption layer | `SupplierOrderSnapshot`, `StatusMap` | Translates supplier status codes to Moduler's stages, so no supplier string leaves the adapter |
| Strategy + Decorator | `ShippingPricePolicy`, `FreeOverThresholdPolicy` | Lets each store price shipping its own way and keeps supplier cost separate from the customer price |
| Cache (read model) | `ShippingRateRepository`, `ShippingRateSyncJob` | Checkout reads only local rates, so a supplier outage never stops a payment |
| Adapter | `SupplierFulfillmentProvider`, `DittofeedSink`, `MetaCapiSink`, `OutgoingWebhookSink` | Isolates third-party APIs |
| Transactional outbox + Observer | `EventPublisher`, `EventDispatcherJob`, `AnalyticsSink` | Medusa's event bus is not transactional with the database; the outbox ensures no order event is lost or sent twice, and fans it out to every sink |
| Decorator | `ConsentGuardSink` | Keeps events from any sink without consent for its purpose |
| Repository | Supplier orders, shipping rates, outbox, commissions | Keeps persistence out of the workflows and lets contract tests run on in-memory fakes |
| Workflow with compensation | `workflows/` (order routing, returns) | Rolls back steps when a supplier or refund call fails mid-way |
| Composition root | `StoreConfig` | Single entry point for brand identity and adapter choices; validated at boot, fails fast |

## Structure

```
moduler/
  packages/
    medusa-plugin/         @moduler/medusa-plugin
      src/
        modules/           domain areas: models, ports, services
        workflows/         order routing, status sync, returns, withdrawal
        jobs/              rate sync, catalog sync, event dispatch, lifecycle, retention
        subscribers/       reactions to Medusa events
        providers/         fulfillment and notification providers
        links/             links between Moduler and Medusa modules
        api/               store, admin and webhook routes
        admin/             widgets and pages (React + Vite)
    storefront-kit/        @moduler/storefront-kit
      src/
        data/              catalog, cart, checkout and account helpers
        components/        unstyled components, with Storybook
        consent/           banner and ConsentManager
        tracking/          track() and Umami script
        mdx/               page renderer
    payment-paypal/        @moduler/payment-paypal, PayPal payment provider for Medusa
    supplier-testkit/      @moduler/supplier-testkit, contract tests and sandbox supplier adapter
  apps/
    starter-backend/       Medusa app: store config, seed
    starter-storefront/    Next.js app: default theme, tokens, MDX pages
  docs/
    README.md
    references/            backlog, architecture, database
    diagrams/              PlantUML sources
    images/                rendered diagrams
```
