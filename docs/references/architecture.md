# Moduler – Architecture

Moduler uses a hexagonal architecture (ports and adapters) inside a Medusa v2 plugin, with a Next.js storefront kit in front. Moduler owns its interfaces. Every outside system is an adapter chosen from the store's config: supplier, CRM, analytics, payment and email. Adding a store, a supplier or an analytics tool means new config or a new adapter, never an edit to checkout, shipping or routing.

![Moduler class diagram](../images/class-diagram.png)

Source: [diagrams/class-diagram.puml](../diagrams/class-diagram.puml).

## Layers

| Layer | Lives in | Contents |
| --- | --- | --- |
| Store inputs | Store repo | StoreConfig (composition root input), seed catalog, MDX pages, Next.js views |
| Presentation | Storefront kit, admin extensions | **Storefront kit:** data client, checkout with shipping options, consent banner, event tracker, affiliate link handler, page renderer, order status page, conversion components. **Admin:** supplier queue, affiliates, commissions, product safety, reviews, unit economics |
| Application | Medusa plugin | API routes; workflows (order routing, order status sync, returns, withdrawal); services (shipping quotes, saved payment methods, attribution, commissions, coupons, consent, reviews, privacy, unit economics); scheduled jobs (event dispatch, lifecycle, catalog sync, shipping rate sync) |
| Domain | Medusa plugin | Supplier order with hand-off status and fulfilment stage; shipping rate and price policy; affiliate and commission rules; commerce event; product safety info; the ports |
| Infrastructure | Medusa plugin, adapter packages, Medusa modules | Supplier adapters (one package each), Medusa fulfillment provider, Dittofeed and Meta sinks, Stripe provider, Moduler's PayPal provider, Promotion module, repositories |

## Patterns, each with its reason

| Pattern | Where | Reason (abstraction test) |
| --- | --- | --- |
| Port + Strategy | SupplierGateway | Two implementations in v1 (sandbox adapter, manual fallback); each store adds its real supplier adapter as its own package |
| Factory | SupplierGatewayRegistry | Picks the adapter per supplier from StoreConfig; a backup supplier takes over without a deploy |
| Anti-corruption layer | SupplierOrderSnapshot + each adapter's StatusMap | Each supplier's status codes are translated to Moduler's fulfilment stages inside the adapter. Checkout, the status page and emails never see a supplier string |
| Strategy + Decorator | ShippingPricePolicy (pass-through, markup, flat) wrapped by FreeOverThresholdPolicy | Stores price shipping differently; the supplier's cost stays separate from what the customer pays |
| Cache (read model) | ShippingRateRepository, fed by ShippingRateSyncJob | In Medusa, a calculated shipping price that errors blocks the cart. Checkout therefore reads only local rates, and a supplier outage never stops a payment |
| Adapter | SupplierFulfillmentProvider, DittofeedSink, MetaCapiSink | Isolates third-party APIs. The Medusa fulfillment provider exposes shipping options and prices, and hands fulfilment to the routing workflow |
| Transactional outbox + Observer | EventPublisher, EventDispatcherJob, AnalyticsSink | Medusa's event bus is not transactional with the database. The outbox guarantees an order event is never lost or sent twice, and one event fans out to every sink |
| Decorator (security boundary) | ConsentGuardSink | A sink without consent for its purpose never receives the event |
| Repository | Supplier orders, shipping rates, outbox, commissions | Keeps persistence out of the workflows; contract tests run on in-memory fakes |
| Workflow with compensation | Order routing, returns | Medusa workflows roll back steps when a supplier or refund call fails mid-way |
| Composition root | StoreConfig loaded at boot | The only place brand identity and adapter choices enter; validated at boot, fails fast |

## How the storefront talks to Moduler

![How a storefront talks to Moduler](../images/storefront-communication.png)

Source: [diagrams/storefront-communication.puml](../diagrams/storefront-communication.puml).

| Path | From | To | Credential | Caching |
| --- | --- | --- | --- | --- |
| Catalog, pages | Next.js server components | Medusa store API | Publishable API key (ties the storefront to its sales channel) | Cached; revalidated on product events (US-08) |
| Cart, checkout, account | Server actions and route handlers, per visitor | Medusa store API | Publishable key + cart id; customer session once signed in | Never cached |
| Moduler routes: events, consent, order status, reviews, withdrawal, one-click buy, privacy | Browser or server, through kit helpers | Moduler's API routes in the plugin | Publishable key; signed tokens for order links; customer session where an account is needed | Never cached |
| Card and wallet payment | Browser | Stripe (Payment Element) | Stripe publishable key; card data never reaches our servers | – |
| PayPal payment | Browser | PayPal (JS SDK buttons) | PayPal client id; approval happens in PayPal's window | – |
| Webhooks and callbacks | Stripe, PayPal, suppliers | Moduler's webhook routes | Signature or token, checked in constant time; inbox for exactly-once | – |
| Admin | Operator's browser | Medusa admin API | Admin session with second factor (US-03) | – |

- Views never call an API directly: they call the storefront kit's helpers, and the kit calls the Medusa JS SDK (`@medusajs/js-sdk`) for Medusa's routes and Moduler's own routes alike. There is no separate Moduler SDK: the kit is that layer.
- Secret keys (Medusa secret API keys, Stripe and PayPal secrets, supplier keys) stay in the backend environment; the storefront holds only publishable values.
- CORS allows only the store's own domain; public routes are rate-limited and validated server-side (US-03).
- The storefront learns about changes through cache revalidation and page loads, not live connections.

## Trust boundaries

**Public internet to storefront and store API**
- Covers events, consent, order status lookup, reviews and photos, privacy requests, email capture and coupon checks.
- All of these are validated server-side by allow-list and rate-limited.
- None of them reveals whether an order, email or code exists.
- The status page uses signed links (HMAC with an expiry) or an order number plus email.

**Third parties to Moduler**
- Stripe and PayPal webhooks and supplier callbacks are signature- or token-checked (constant-time compare) or IP allow-listed.
- Each is recorded in an inbox so it is processed exactly once.

**Moduler to third parties**
- Each adapter receives only the fields its purpose needs.
- Outgoing webhooks go to HTTPS endpoints only, are signed per endpoint, and never to private or local addresses.
- Secrets come from the environment.
- Consent-gated sinks pass through ConsentGuardSink.

**Operators**
- The admin requires a strong password and a second factor (TOTP, Medusa Auth Module) for every admin user.
- Supplier addresses are visible only for orders in the manual queue.

## Shipping and order status: supplier-neutral

Checkout shipping and the order status page are Moduler features. A supplier only feeds them through its adapter. To change supplier, you write one adapter package with three parts: order calls, a rate table and a status map. Checkout, the status page, the workflows and the emails stay untouched.

| Concern | Moduler owns (same for every supplier and store) | Adapter supplies (per supplier) | Store sets (per brand) |
| --- | --- | --- | --- |
| Shipping methods | Medusa calculated shipping options, local rate cache, cart weight sum, hiding a method that can't ship | Methods and rate table: countries, weight bands, cost, handling and transit days | Price policy: pass-through, markup, flat, free over a threshold |
| Delivery estimate | Today + handling + transit in working days, shown on product, cart and checkout; replaced by the supplier's planned date once known | Handling and transit days, planned delivery date | Wording |
| Order status | Stages RECEIVED → PREPARING → SHIPPED → DELIVERED (+ CANCELLED), forward-only; timeline, events, emails; HOLD alerts the operator | Status map: its codes → a stage, or HOLD | Step labels, colours, email templates |

A status map is a table in the adapter, for example:

| Stage | Example supplier statuses |
| --- | --- |
| RECEIVED | accepted, awaiting production |
| PREPARING | in production, packing |
| SHIPPED | handed to carrier (with tracking) |
| DELIVERED | delivered |
| CANCELLED | cancelled |
| HOLD (operator alerted, customer sees the last stage) | payment failed, missing details, any unknown status |

Variant weight is mandatory to publish. v1 allows one supplier per cart.

## Story to class traceability

| Stories | Main classes |
| --- | --- |
| US-01, US-02 | StoreConfig, composition root, CI brand check (build tooling) |
| US-03, US-04, US-05 | Cross-cutting middleware, logger, Medusa regions and tax |
| US-06, US-07 | CatalogSeed, ProductSafetyInfo, ApprovedClaim, SafetyInfoService, ProductSafetyWidget |
| US-08, US-09 | CommerceClient, PageRenderer, MdxPages, StoreViews |
| US-10 | ConsentManager, ConsentService, StoreApiRoutes |
| US-11, US-12, US-32 | CommerceClient, CheckoutFlow, MedusaStripeProvider |
| US-13, US-24, US-27, US-28, US-33 | EventTracker, EventPublisher, EventDispatcherJob, ConsentGuardSink, DittofeedSink, MetaCapiSink, UmamiScript |
| US-14 to US-17, US-31, US-35 | SupplierGateway, SupplierGatewayRegistry, ManualSupplierAdapter, ApiSupplierAdapter, SandboxSupplierAdapter, SupplierOrder, OrderRoutingWorkflow, CatalogSyncJob, SupplierQueueWidget, WebhookVerifier |
| US-18 | OrderStatusSyncWorkflow, SupplierOrderSnapshot, FulfilmentStage, OrderStatusPage, StoreApiRoutes |
| US-19 | ReturnWorkflow, CommissionService |
| US-20, US-26 | CouponIssuer, MedusaPromotionModule, LifecycleScheduler |
| US-21, US-22, US-23 | Affiliate, AffiliateLinkHandler, AttributionService, CommissionService, CommissionEntry, AffiliateAdminPage, CommissionReportPage |
| US-25 | DittofeedNotificationProvider |
| US-29 | ReviewService, Review, ReviewModerationWidget |
| US-30 | PrivacyService |
| US-42 | SupplierFulfillmentProvider, ShippingQuoteService, ShippingRateSyncJob, ShippingRate, ShippingPricePolicy and its implementations, DeliveryEstimator, ShippingRateRepository |
| US-43 | ConversionComponents, CheckoutFlow |
| US-44 | UnitEconomicsPage, UnitEconomicsService |
| US-45 | WithdrawalForm, WithdrawalWorkflow, WithdrawalStatement, ReturnWorkflow |
| US-46 | OneClickBuy, SavedPaymentMethodService, CheckoutFlow, MedusaStripeProvider |
| US-47 | Medusa admin, SupplierQueueWidget, ProductSafetyWidget, ReviewModerationWidget, AffiliateAdminPage, CommissionReportPage, UnitEconomicsPage, WebhookEndpointsPage |
| US-48 | OutgoingWebhookSink, WebhookEndpointsPage, EventDispatcherJob, ConsentGuardSink |

## Platform facts the design relies on

Checked against the official documentation in December 2026.

| Area | Fact | Consequence for Moduler |
| --- | --- | --- |
| Packaging | [Medusa plugins](https://docs.medusajs.com/learn/fundamentals/plugins/create) carry modules, providers, workflows, routes, subscribers, jobs, links, admin extensions and migrations (Medusa 2.3+) and install from npm or a private registry | Moduler ships as `@moduler/medusa-plugin`; no fork |
| Payments | The [Medusa Stripe provider](https://docs.medusajs.com/resources/commerce-modules/payment/payment-provider/stripe) accepts automatic payment methods and a payment method configuration. Medusa's payment module takes any provider through one interface; Medusa ships no official PayPal provider, only community packages | Stripe through the official provider; PayPal through Moduler's own provider package; other providers per store (US-12) |
| Promotions | [Medusa promotions](https://docs.medusajs.com/resources/commerce-modules/promotion) and [campaigns](https://docs.medusajs.com/resources/commerce-modules/promotion/campaign) give amount or percentage off items, shipping or order, with usage limits globally or per customer (2.11+) | Coupons and creator codes without a custom engine (US-20, US-21) |
| Volume tiers | Medusa prices support minimum and maximum quantities | "Buy more, save more" without coupons (US-06) |
| Shipping | A [fulfillment provider](https://docs.medusajs.com/resources/references/fulfillment/provider) lists options and prices calculated options; the price is recomputed on every cart refresh and an error blocks the cart | Prices come from a local rate cache, never a live supplier call (US-42) |
| Saved cards | Medusa's Payment Module keeps an [account holder](https://docs.medusajs.com/resources/how-to-tutorials/tutorials/saved-payment-methods) per customer at the provider; the Stripe provider saves a card with `setup_future_usage` and lists it with `listPaymentMethods`; the listing route needs customer authentication | One-click buy without storing card data (US-46) |
| Withdrawal | Since 19 June 2026, EU online sellers must offer a [withdrawal function](https://www.hoganlovells.com/en/publications/eu-consumer-protection-law-update-new-mandatory-withdrawal-button-what-online-traders-need-to-know): an unambiguous label, a confirmation step, and an acknowledgement on a durable medium with the date and time | Online withdrawal function (US-45) |
| Admin security | Medusa's Auth Module provides [multi-factor authentication](https://medusajs.com/blog/announcing-mfa) (TOTP and recovery codes), set up from the admin dashboard | Second factor required for every admin user (US-03); no IP allow-list |
| Events | Medusa's event bus is not part of the database transaction | Transactional outbox (US-13) |
| Affiliation | [CNIL](https://donneespersonnelles.fr/affiliation-attribution-refus-cookies): trackers used to bill affiliation need consent; promo codes attribute by contract | Consent-gated links with a code fallback (US-22) |
| Self-hosted tools | Dittofeed and Umami are open source and self-hostable; Dittofeed serves several stores through workspaces | Both run beside each store's stack (US-24, US-27) |

## Still to verify before build

- [ ] Retention periods for consent proof, privacy-request log and affiliate data, with counsel.
