# Moduler – Architecture

## Informations

![Class diagram](../images/class-diagram.png)

### Languages

| Language | Where |
|---|---|
| TypeScript | Medusa plugin, storefront kit, provider packages, starter |
| TSX (React) | Admin extensions and storefront components |
| Markdown, MDX | Pages of the admin, pages of the store's files |
| Shell | Database creation and backups of the starter |
| CSS | Design tokens, components of the storefront kit, themes |
| YAML | Docker Compose stack and CI |
| PlantUML | Diagrams |

### Users

| User | Who | What they can do |
|---|---|---|
| Shopper | Visitor who buys as a guest | Browse, buy, follow an order, withdraw, leave a review, manage privacy choices |
| Customer | Shopper with an account | Everything a shopper can do, plus see past orders, reorder, save cards, manage subscriptions |
| Operator | Person who runs the store from the admin | Manage catalog, orders, supplier queue, claims, reviews, subscriptions, affiliates, webhooks, reports, invoices, disputes, pages, pictures, suppliers, accounts and the settings of the store, within their role: owner, manager or support. In the supplier queue, sees customer addresses only for orders in that queue |
| Affiliate | Partner who promotes the store | Share a code or a link, earn commissions, follow payouts |
| Store developer | Developer who opens a store from the starter | Set the config, catalog, theme and supplier connector |

## Interactions

### Actors

![Architecture](../images/architecture.png)

| Actor | Kind | Direction | Communication |
|---|---|---|---|
| Browser: cart, checkout, account, forms, events, consent | Internal | Calls the storefront | `/api/store/*`, the only API a browser uses: listed routes, same-origin requests, session and cart in `HttpOnly` cookies |
| Storefront: catalog and pages | Internal | Calls us | Medusa store API and Moduler API routes from Next.js server components, cached until the catalog or a setting changes; publishable key |
| Storefront: `/api/store/*` | Internal | Calls us | The same APIs from its route handler; publishable key + cart id, customer or affiliate session where an account is needed, signed tokens for email links |
| Backend: catalog or setting changed | Internal | Calls the storefront | `POST /api/store/revalidate?what=catalog`, `settings` or `pages`; shared secret |
| Admin | Internal | Calls us | Medusa and Moduler admin API routes from the operator's browser; admin session with strong password and second factor (TOTP) |
| Storefront: old addresses | Internal | Calls us | `GET /store/moduler/redirects` from the proxy of the storefront, every 30 seconds while it has visitors; publishable key |
| Stripe | Third party | Both | Payment Element in the browser (publishable key); Stripe API from the backend (secret key), including Connect for affiliate payouts; signed webhooks, disputes included |
| PayPal | Third party | Both | JS SDK buttons in the browser (client id); REST Orders API and Payouts from the backend (secret); verified webhooks |
| Supplier | Third party | Both | Supplier API through the store's adapter (API key); callbacks with a signature or token |
| Email service | Third party | Called by us | Emails from the backend, by SMTP (user and password), through Dittofeed, or through an adapter of the store |
| Marketing tool | Third party, or self-hosted for Dittofeed | Called by us | Profiles, events from the outbox and hourly reading of opt-outs, through `MarketingGateway`; with Dittofeed, write key and admin key |
| Analytics tool | Third party, or self-hosted for Umami | Called by the browser, or by us for a server-side sink | Script loaded by a `Tracker`; with Umami, website id |
| Meta | Third party | Called by us and the browser | Browser Pixel and server Conversions API, with marketing consent; access token in the backend |
| Google Ads | Third party | Called by the browser | Google tag with Consent Mode, loaded after marketing consent |
| Other CRM or tools | Third party | Called by us | Outgoing HTTPS webhooks; HMAC signature, one secret per endpoint |

### Security

| Boundary | Between | Main controls |
|---|---|---|
| TB1 | Public internet and storefront / store API | Same-origin check and allow-list of routes in the storefront, server-side validation, rate limits per visitor address. Order status needs a signed expiring link (HMAC) or order number + email. No answer reveals whether an order, email or code exists. Security headers and a content security policy on every page |
| TB2 | Supplier and order data | Adapter receives only fulfilment fields. Callbacks checked by the adapter by signature or token (constant-time compare), then processed exactly once through an inbox |
| TB3 | Events and marketing tools and store backend | Meta and marketing webhooks receive events only with marketing consent (`ConsentGuardSink`); the marketing tool only for people whose email the store has. An installed tracker or sink states the consent it needs, and Moduler enforces it. Webhooks are HTTPS only, signed per endpoint, never sent to private or local addresses |
| TB4 | Payment providers and store backend | Card data never reaches the server. Webhook signatures verified; the cart completes once, whatever the number of webhooks. Payout and dispute webhooks go through the inbox |

| Rule | Why |
|---|---|
| Customers and affiliates have no password: a signed link in an email signs them in, once | Nothing to guess, leak or reset, and the email is verified |
| Only operators have a password: 12 characters at least, and no admin screen opens without a second factor | The admin reaches every customer's data |
| Every admin route belongs to an area that names the roles allowed; a route that is in none is for owners only | A new route of Medusa or Moduler stays closed until someone decides |
| Failed sign-ins slow the next ones down, per address and per email, and never lock an account | Guessing takes too long, and nobody can keep an operator out on purpose |
| The text of a page of the admin is plain Markdown: neither HTML nor code | An operator who writes a page cannot run a script in the browser of a customer |
| Consent is checked by Moduler, not by the adapters | A new tool cannot forget it |
| No setting is a secret: secrets are environment variables, and the admin shows only whether one is set | The browser may receive a setting; a leaked config, database or admin session gives no key |
| The storefront receives the settings of a list, without costs, margins or promotion names | A new setting stays private until someone adds it to the list |
| Every change made in the admin, Medusa's screens included, is a row of `audit_log`, with the names of the fields and no personal value; the database refuses to change a log or an invoice | We can tell who changed what, and nobody can hide it |
| The delays of failed sign-ins are in the database, under a keyed hash; the rate limiter counts in the memory of one process | A store runs one web process; a store with several puts the limit in its proxy |
| Logs hold no email, phone, address or payment data; the logger removes them | Logs are read and kept more widely than the database |

### Modules

#### Class

| Module | Role | Main classes |
|---|---|---|
| Settings | What the operators choose about their store, and its features | `SettingsModuleService`, `SettingsDesk` |
| Product information | Safety information, approved claims, daily prices and translations | `ProductInfoModuleService`, `CatalogImport`, `CatalogTranslations`, `PriceHistory` |
| Supply | Supplier orders, stages, shipments, shipping rates, supplier catalog | `SupplyModuleService`, `OrderRouting`, `OrderStatusSync`, `OrderStatusService`, `ShippingQuoteService`, `SupplierSync`, `CatalogSync`, `SupplierProducts`, `Suppliers`, `SupplierDesk`, `SupplierGateway`, `SupplierGatewayRegistry`, `StatusMap`, `ShippingPricePolicy`, `SupplierFulfillmentProvider` |
| Orders | Capture and routing, withdrawal, cancellation, returns and one-click buy | `CustomerOrdersModuleService`, `OrderLifecycle`, `Withdrawals`, `OrderChanges`, `SavedCards`, `CardPayments`, `AccountCarts`, `OneClickBuy` |
| Subscriptions | Intervals of a product, subscriptions, renewals and their notices | `SubscriptionsModuleService`, `Subscriptions`, `SubscriptionRenewals`, `SubscriptionNotices` |
| Promotions and affiliates | Single-use coupons, creator codes, attribution, commissions, payouts | `AffiliatesModuleService`, `CouponIssuer`, `CartCodes`, `AffiliateDesk`, `AffiliatePortal`, `AffiliatePayouts`, `AffiliatePayoutGateway` |
| Events, consent, privacy | Outbox, webhook inbox, sinks, lifecycle events, emails, consent records, export, erasure and retention | `EventsModuleService`, `EventPublisher`, `EventDispatcher`, `SinkRegistry`, `EventSink`, `ConsentGuardSink`, `MarketingSink`, `OrderEmailSink`, `OutgoingWebhookSink`, `WebhookEndpoints`, `LifecycleScheduler`, `MarketingGateway`, `MarketingProfiles`, `TransactionalMailer`, `Emails`, `PrivacyService`, `DataRetention`, `OrderRetention` |
| Reviews | Invites, reviews, photos, moderation | `ReviewsModuleService`, `ReviewDesk` |
| Logs | Changes of the admin and sign-ins | `LogsModuleService`, `ActivityLog` |
| Accounts | Roles of the operators, invitations, delays after failed sign-ins | `AccountsModuleService`, `Accounts`, `SignInGuard` |
| Invoices | Invoices, credit notes, VAT per country | `InvoicesModuleService`, `Invoices` |
| Disputes | Payments contested at Stripe or PayPal | `DisputesModuleService`, `Disputes`, `DisputeProvider` |
| Pages | Pages and articles written in the admin | `PagesModuleService`, `Pages` |
| Media | Pictures of the pages | `MediaModuleService`, `MediaLibrary` |
| Search engines | Titles and descriptions of products and categories; old addresses | `SeoModuleService`, `RedirectsModuleService`, `AddressBook` |
| Reporting | Unit economics and daily P&L | `ReportingModuleService`, `UnitEconomics` |

A module service holds the tables of its module and the rules on them. The classes in `services/` use them together with Medusa's modules. `runtime.ts` builds them all from the store config, and again once a setting changes.

#### Where a setting is

| Place | Content | Read by |
|---|---|---|
| Table `store_setting` | Everything an operator decides. `packages/config/src/settings.ts` has the schema, the defaults, and the checks between settings | Backend: `SettingsModuleService`, at most 5 seconds late in another process. Storefront: `LiveConfig`, through `/store/moduler/settings` |
| Table `supplier` | The suppliers and their accounts | `Suppliers` |
| `store/store.config.ts` | What goes with the code: languages, regions, limits | Both, at start |
| Environment | Secrets, addresses, services in use and their accounts | Both, at start |

`BaseConfig` is what is known at start, `StoreSettings` what the database holds, and `StoreConfig` both together. A setting has one place only. To add one to the database, add it to the schema with a default, and its label to `@modulerjs/languages`: the admin page, the validation and the row in each store follow.

#### One name per feature

A feature that a store can have or not, such as subscriptions, affiliates or reviews, has one plural name, used everywhere:

| Where | Content | Example |
|---|---|---|
| `packages/medusa-plugin/src/modules/<name>/` | Its own data module: tables, rules on them, migrations. No other feature shares it | `modules/subscriptions/` |
| `packages/medusa-plugin/src/services/<name>/` | Its logic | `services/subscriptions/` |
| `src/api/admin/moduler/<name>/`, `src/api/store/moduler/<name>/` | Its routes. A route about one product is under `products/[id]/`, and the signed-in space of affiliates is `affiliate-portal/` | `api/store/moduler/subscriptions/` |
| `src/admin/routes/supplier/<name>/` | Its page in the admin | `admin/routes/supplier/subscriptions/` |
| `packages/storefront-kit/src/<name>/` | Its pages in the storefront | `subscriptions/` |
| `flags.<name>` and `<name>` in the settings | Its switch and its settings | `flags.subscriptions`, `subscriptions` |

What serves several features keeps its own folder: `services/payouts/` sends money, and the affiliates use it.

### Packages

| Package | Use |
|---|---|
| Medusa | Products, carts, orders, customers and promotions; extended through a plugin, never forked |
| Medusa Stripe provider | Payments and saved cards |
| Medusa fulfillment provider interface | Shipping options and calculated prices, served from local rates |
| Medusa Translation Module | Product, category and option texts in each language |
| `Intl` of JavaScript | Plural rules, dates, amounts and language names, without a library |
| Medusa Auth Module | Multi-factor authentication for admin users |
| Next.js, React | Storefront kit and themes |
| next-mdx-remote | Pages of the storefront: MDX files with the approved components, plain Markdown from the admin |
| react-markdown, remark-gfm | Preview of a page in the admin |
| PDFKit, DejaVu fonts | Invoices in PDF |
| Zod | Validates the store config at boot and incoming requests; its schemas also give the names of the `STORE_…` variables and the forms of the settings page |
| Nodemailer | Sends the emails by SMTP, in `integration-email-smtp` |
| sharp | Re-encodes the pictures of reviews and of the media library, which removes their metadata |
| PostgreSQL | Store data |
| Redis | Queues and locks, and the cache of the catalog when the store turns it on |
| Playwright, axe, Lighthouse | Test purchase, accessibility and performance budgets of the starter |
| TypeDoc | Documentation site and API reference |

### Patterns

| Pattern | Where | Why |
|---|---|---|
| Port + Strategy | `SupplierGateway`, `TransactionalMailer`, `MarketingGateway`, `EventSink`, `Tracker`, `AffiliatePayoutGateway`, `DisputeProvider` | A store changes its supplier, email, marketing, analytics or payment service with one package and one choice, without a Moduler release |
| Descriptor | `defineIntegration` | One definition gives the settings, the variables, the secrets, the consent and the security policy of a service, so that neither the plugin nor the kit knows any service |
| Descriptor + Factory | `SupplierConnector`, `SupplierGatewayRegistry` | A connector states its keys and what it asks about an account; the registry builds one adapter for each supplier of the database |
| Factory | `createMailer`, `createMarketing`, `createEventSinks`, `SinkRegistry` | Picks each adapter by its key, among those the store installs; `SinkRegistry` also builds the webhook endpoints created in the admin |
| Anti-corruption layer | `SupplierOrderSnapshot`, `StatusMap` | Translates supplier status codes to Moduler's stages, so no service or customer page depends on a supplier string; the raw status is kept for operators only |
| Strategy + Decorator | `ShippingPricePolicy`, `FreeOverThresholdPolicy` | Lets each store price shipping its own way and keeps supplier cost separate from the customer price |
| Cache (read model) | `ShippingQuoteService`, `SupplierSync` | Checkout reads only local rates, so a supplier outage never stops a payment |
| Adapter | `adapters/`, `SupplierFulfillmentProvider` | Isolates third-party APIs |
| Transactional outbox + Observer | `EventPublisher`, `EventDispatcher`, `EventSink` | Medusa's event bus is not transactional with the database; the outbox ensures no order event is lost, fans it out to every sink, and gives each event an id that lets a sink drop a repeat |
| Inbox | `EventsModuleService.processWebhookOnce` | Suppliers and payout providers may send a webhook twice; each one is recorded and processed once |
| Decorator | `ConsentGuardSink` | Keeps an event from every sink whose purpose the person did not accept |
| Workflow with compensation | `workflows/hooks/complete-cart.ts` | The order's outbox row is written inside Medusa's cart completion, and removed if the completion fails |
| Idempotent service + job | Routing, status sync, returns, payouts, renewals | Each step is safe to repeat and a job repeats what is not finished, from a list written with the order, so a crash or an outage at a supplier or a bank needs no rollback across systems |
| Backend for frontend | `StoreApi` | The browser never holds a key or a session token, and the backend is not on the public internet except for webhooks and the admin |
| Port + fakes | `Prompter`, `Runner` in `@modulerjs/cli` | The same deployment asks a person or reads variables, and its tests need neither a terminal nor Docker |
| Allow-list decorator | `catalogOnly` | Medusa has one switch to cache all its queries, customers and rights included; this keeps the catalog and refuses the rest, even what Medusa adds later |
| Composition root | `runtime.ts`, `StoreConfig` | Single entry point for the config, the settings and the adapters. What is known at start is checked at start, and a changed setting is checked before it is saved |
| Contract | `Theme` and `defineTheme` in the storefront kit | The kit prepares what a page needs, the theme draws it: each one changes without the other |
| Append-only table | `audit_log`, `auth_log`, `invoice` | A trigger of the database refuses an update, whatever the code does |
| Last known good copy | `Backend` of the storefront kit | It keeps the last 200 answers about the settings and the catalog, so that pages still open while the backend restarts |

## Structure

```
moduler/
  .github/workflows/       CI: lint, types, tests, brand check, audit, docs, release
  .changeset/              pending version bumps and changelogs
  packages/
    config/                @modulerjs/config: StoreConfig, its variables, settings and event schemas (Zod), the definition of an integration, ports for suppliers, emails, marketing, events, trackers and payments, status map
    languages/             @modulerjs/languages: texts of the interface, emails and admin, one folder per language
    medusa-plugin/         @modulerjs/medusa-plugin
      src/
        config/            the Medusa configuration of a store, from its config
        modules/           one folder per module above: tables, rules, migrations
        services/          one folder per area: what the routes, jobs and subscribers call
        adapters/          webhooks, order emails, PayPal and Stripe payouts and disputes, manual supplier
        providers/         fulfillment and notification providers of Medusa
        workflows/hooks/   steps added to Medusa workflows
        jobs/              routing, status, rate, catalog and opt-out sync, event dispatch, lifecycle, prices, commissions, payouts, renewals, margins, invoices, disputes, addresses, retention
        subscribers/       reactions to Medusa events
        api/               store, admin and webhook routes
        admin/             widgets and pages (React + Vite)
        lib/               signatures, encryption, public HTTPS client, CSV, logger, rate limiter
        integrations.ts    picks the email, marketing and event adapters
        runtime.ts         builds the services from the store config
      integration-tests/   the plugin in a Medusa application, over HTTP
    storefront-kit/        @modulerjs/storefront-kit
      src/
        data/              backend client, live settings, catalog, and StoreApi, the handler of /api/store
        client/            store and cart context, forms
        checkout/          checkout, payment renderers
        components/        unstyled components
        orders/            order status and withdrawal pages
        reviews/           reviews of a product, and the form of the email
        account/           account, sign-in, one-click buy
        subscriptions/     a subscription in the account, and from an email
        affiliates/        affiliate links and portal
        consent/           banner and ConsentManager
        tracking/          track(), TrackingScripts, events to the backend
        pages/, mdx/       pages of the admin and MDX files, and the components they may use
        theme/             what a theme provides and receives, and what each page gives it
        redirects.ts       old addresses, in the proxy of the storefront
        seo/               sitemap, robots, canonical URLs, structured data
    theme/                 @modulerjs/theme: example themes, one folder each
      default/             the theme of a new store
    integration-*/         @modulerjs/integration-<family>-<name>, one per outside service
      src/
        index.ts           definition: settings, secrets, consent, addresses
        server.ts          adapters for the backend
        browser.ts         trackers or payment component for the storefront
    cli/                   @modulerjs/cli, the command `moduler`: setup, deploy, update, backup, restore
    supplier-testkit/      @modulerjs/supplier-testkit, contract tests and sandbox supplier adapter
  scripts/                 brand check, local registry
  docs/
    README.md
    guides/                how-to guides
    references/            backlog, architecture, database
    diagrams/              PlantUML sources
    images/                rendered diagrams

moduler-web-template/      the starter, in its own repository, copied to open a store
  store/                   what makes the store: config, integrations, MDX pages, texts
  demo/                    sample catalog and its pictures
  local/                   private catalogs and scripts, ignored by Git
  apps/
    backend/               Medusa app: plugin, suppliers, integrations, scripts to configure and import
    storefront/            Next.js app: choice of the theme, pages that load the data, trackers, payment components
  e2e/                     test purchase, accessibility and performance budgets
  infra/                   services passed to the apps, Caddy, Postgres, backup and uptime checks
  compose.yaml             one stack per store
  .env.example             names of the secrets, without values, and of the services
```

### Dependencies

An arrow reads "depends on".

```
store apps -> storefront-kit -> config, languages
           -> theme          -> storefront-kit
           -> medusa-plugin  -> config, languages, integration-payment-paypal
           -> integration-*  -> config
integration-email-smtp, integration-marketing-dittofeed -> languages
integration-email-dittofeed -> integration-marketing-dittofeed
languages        -> config
supplier-testkit -> config
cli              -> nothing: a server installs it alone
```

The ports are in `@modulerjs/config`, and those of the browser in its entry `browser`, so that an integration depends on neither the plugin nor the kit. The plugin uses PayPal's client for the payouts of affiliates.
