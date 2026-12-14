# Moduler – Overview

Moduler is a reusable commerce base: a Medusa v2 backend plugin plus a Next.js storefront kit. Any of our stores runs on it. A store supplies only its config, products and Next.js views. No store name, colour, copy or domain ever enters Moduler.

Status: conception, draft. Packaging and the upstream contribution policy are validated; the objective, backlog, architecture and database await validation. Proposed decisions are listed in the backlog.

## Objective

Moduler v1 must let us open a new store by writing only config, products, pages and views.

**Problem.** Every store we open rebuilds the same plumbing: checkout, payments, coupons, supplier hand-off, shipping, order tracking, CRM sync, affiliates, consent and GDPR. Built once per brand, that plumbing drifts, breaks differently in each store and eats the time that should go to products and marketing. Shopify, WooCommerce, Wix and Vendure are ruled out, so the base is Medusa v2 with a Next.js storefront.

### Users and roles

| Role | Who | What they do with Moduler |
| --- | --- | --- |
| Shopper | Visitor of any store | Browses, applies a coupon or creator code, picks a shipping method, pays as guest by card, wallet, PayPal or buy-now-pay-later |
| Customer | Anyone with an order | Follows the order on the status page, cancels before dispatch, returns within 14 days, optionally keeps an account |
| Operator | Founders running a store | Manages catalog, prices, promotions, affiliates, supplier queue, refunds and unit economics in the Medusa admin |
| Affiliate | Creator or partner | Shares a link or a code; is credited on attributed orders; is paid outside the system in v1 |
| Supplier | Dropshipper, wholesaler or white-label maker | Receives orders through its API adapter, returns statuses, tracking, shipping rates and stock |
| Store developer | Us, opening store N | Creates a store from the starter, adds config, seed products, pages and Next.js views |
| Connected systems | Stripe, Dittofeed, Umami, Meta | Receive only the events and fields their purpose and the shopper's consent allow |

### Success criteria

| Metric | Target |
| --- | --- |
| Time to open a new store | Starter to a paid test order in 1 working day, with no change inside Moduler packages |
| Brand neutrality | Zero store names, colours, copy or domains in Moduler packages; enforced by a CI check |
| Moduler upgrade per store | A version bump in the store repo; no merge of Moduler code |
| Supplier swap | New adapter package + config row; no change to checkout, shipping, status page, storefront or data model |
| Payment success | Card, Apple Pay, Google Pay and PayPal through one checkout; exactly one order per paid cart, even on refresh |
| Event delivery | Every commerce event reaches Dittofeed once (idempotent); consent-gated tools receive nothing without consent |
| Affiliate attribution | 100% of orders using a code are attributed; commission report per affiliate per month |
| Mobile performance | LCP under 2.3 s, CLS under 0.1 and INP under 200 ms on 4G mobile for home, product and checkout pages of the starter views; enforced in CI |
| First store live | First store's soft launch in France on Moduler v1, March 2027 |

### Scope of v1

In scope:
- Medusa v2 backend plugin and a Next.js storefront kit.
- Stripe: cards, Apple Pay, Google Pay, PayPal and buy-now-pay-later.
- Coupon codes and creator codes.
- Event tracking and automation through Dittofeed.
- Affiliates with links and codes.
- A supplier port with swappable API adapters, supplier-neutral shipping rates at checkout and an order status page.
- Conversion components for product pages and funnels.
- Guest checkout, transactional emails, consent, GDPR export and erasure, cancellation and 14-day returns.
- Product safety information (GPSR) and verified reviews.

Out of scope for v1:
- Affiliate self-service portal and automatic payouts.
- Subscriptions, marketplaces, multi-warehouse inventory.
- A headless CMS and an AI support assistant.
- Store-specific features such as a quiz. These are built in a store on Moduler's extension points, or promoted into Moduler once a second store needs them.

### Constraints

- **Stack:** Medusa v2 (current line 2.23), Next.js, TypeScript, Postgres, Redis. No Shopify, WooCommerce, Wix or Vendure. Medusa core is never forked (see contributing upstream).
- **Payments:** Stripe, with PayPal through Stripe.
- **Suppliers:** only suppliers with an order API, official or integrated by us.
- **Team and hosting:** two founders. Self-hosted, one Docker Compose stack per store. Hosting and data processing stay in the EU.
- **Timeline:** about 10 weeks to v1 for the first store's March 2027 soft launch.

### Data handled and sensitivity

| Data | Sensitivity | Rule |
| --- | --- | --- |
| Name, email, phone, addresses | Personal (GDPR) | Sent to a supplier only for fulfilment; kept for legal retention, then erased |
| Payment data | Card and wallet data | Never touches our servers: Stripe hosted fields |
| Browsing and commerce events | Personal under ePrivacy | Umami cookieless for everyone (session replays only after consent); Meta only after consent; no PII in event properties |
| Affiliate identity and earnings | Personal | Handle, contact email and commission only; no bank details in v1 |
| Marketing profile in Dittofeed | Personal | Created only with an email; marketing messages only with opt-in; one-click unsubscribe |
| Reviews and review photos | Personal | Verified buyers only, publish consent, photos stripped of metadata, removable on request |

**Regulations:**
- GDPR and ePrivacy, including French CNIL rules on trackers.
- EU consumer law: 14-day withdrawal, Omnibus price display, the fake-review ban.
- The General Product Safety Regulation (GPSR) for online listings.
- EU VAT with the OSS scheme.
- Category rules, for example for cosmetics, belong to each store.

## Core vs store

| Moduler (versioned packages) | Store repo (per brand) |
| --- | --- |
| `@moduler/medusa-plugin`: modules, workflows, API routes, jobs, admin widgets, migrations | `StoreConfig`: identity, regions, payments, suppliers, shipping policy, affiliates, analytics, flags |
| `@moduler/storefront-kit`: data client, checkout, consent, tracking, page renderer, conversion components | Seed catalog (products, bundles, tiers) |
| `@moduler/supplier-testkit`: supplier port contract suite and sandbox adapter | MDX pages (legal, about, FAQ, guides, landing pages) |
| Starter repo to create a store | Next.js views, styling, labels and copy |
| | Supplier adapter packages for the store's suppliers, built against the supplier port |

Everything a shopper or operator relies on lives in Moduler. A store repo holds only what makes the brand different, plus the adapters for its own suppliers. A feature that two stores need moves into Moduler. A feature only one store needs is built in that store on Moduler's extension points.

## Releases

- **C1:** Moduler v1, ready for the first store's soft launch (end of February 2027).
- **C2:** needed by the first store's public launch (April 2027).
- **Later:** after launch.
