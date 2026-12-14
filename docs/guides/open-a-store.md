# Open a store

Target workflow for Moduler v1 (US-01, US-02, US-06, US-09). Goal: starter to a paid test order in one working day, with no change inside Moduler packages.

## 1. Create the repo from the starter

Create the store repo from the starter (`apps/starter-backend` and `apps/starter-storefront`). It pins `@moduler/medusa-plugin`, `@moduler/storefront-kit` and `@moduler/supplier-testkit` to one version.

## 2. Write the store config

Fill the typed `StoreConfig` (validated at boot, US-02):
- **Identity:** store name, domain, support email, legal entity.
- **Regions:** currencies, locales, VAT.
- **Payments:** enabled payment methods.
- **Supply:** supplier adapters and the shipping price policy (pass-through, markup, flat, free over a threshold).
- **Analytics and flags:** analytics keys and feature flags (for example `metaCapi`, `reviews`).

Secrets stay in the environment. Commit only `.env.example`. A missing required key stops the boot with its name.

## 3. Load the catalog

Write the seed file: products, variants with weight in grams, prices and quantity tiers, categories, bundles, product safety information and approved claims. The import is idempotent by handle and SKU (US-06), and a variant without a weight cannot be published.

## 4. Add pages

Add MDX pages in the store repo. The build fails until these exist for every locale (US-09):
- Terms
- Privacy
- Shipping
- Returns
- Legal notice
- Contact
- Cookie policy

Add About, FAQ, guides and landing pages with the kit's components.

## 5. Build the views

Compose the storefront kit's components in Next.js views. That includes the product page blocks, trust bar, delivery estimate, bundle upsell and order status page (US-43, US-18). Styling, labels and copy live only here.

## 6. Connect a supplier

Start on the sandbox adapter from `@moduler/supplier-testkit`. Switch to the store's real supplier adapter when it passes the contract suite ([Add a supplier adapter](add-a-supplier-adapter.md)).

## 7. Run a test order

Run the stack, then place a Stripe test-mode order. Check that:
- the order reaches the supplier adapter;
- the status page moves through its stages;
- the events reach the outbox and the analytics tools (US-13).
