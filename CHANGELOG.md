# Changelog of the template

A store copies this template once: later versions do not reach it. `version` in `package.json` is the version it started from. For each newer version, this file says what a store should copy by hand, and why. What is in the `@modulerjs` packages comes with their updates and is not here.

## 1.0.0

- First version.
- The design is in `themes/`, one folder for each theme, and starts with Linen. `theme` in `store/store.config.ts` names the one in use, for the shop and for the emails; the page files only load the data and give it to the theme.
- `/blog` lists the articles, and the pages written in the admin show next to those of `store/content`.
- `STORE_CDN_ADAPTER_KEY` names the CDN in front of the store. `apps/storefront/src/lib/cdns.ts` empties its cache, and `infra/caddy/visitors` has a file for each CDN, which says how to know the address of a visitor.
- `apps/backend/src/emails.ts` gives the emails their design, from the theme; their words are in the admin.
- `store/integrations.ts` lists a `sandbox` for each family of services, which `.env` can choose during development.
- `npm run campaigns` prepares the marketing tool.
- The simulated supplier comes from `@modulerjs/module-supplier-sandbox`, and accepts every SKU.
- The template has no sample product and no test: `npx @modulerjs/store-testkit` tests a store, or adds the samples to a new one, and `npx @modulerjs/theme-testkit` checks its themes.
- `npm run operator` creates an owner of the store. `medusa user` creates an account without a role, which cannot open the admin.
