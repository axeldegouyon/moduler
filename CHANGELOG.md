# Changelog of the template

A store copies this template once: later versions do not reach it. `version` in `package.json` is the version it started from. For each newer version, this file says what a store should copy by hand, and why. What is in the `@modulerjs` packages comes with their updates and is not here.

## 1.0.0

- First version.
- The design comes from `@modulerjs/theme/default`. `apps/storefront/src/lib/theme.ts` and `src/theme.css` choose the theme; the page files only load the data and give it to the theme.
- `/blog` lists the articles, and the pages written in the admin show next to those of `store/content`.
- `infra/caddy/visitors.caddy` and `cloudflare-visitors.caddy` say how to know the address of a visitor, and `CLOUDFLARE_ZONE_ID` and `CLOUDFLARE_API_TOKEN` empty the cache of Cloudflare.
- `npm run operator` creates an owner of the store. `medusa user` creates an account without a role, which cannot open the admin.
