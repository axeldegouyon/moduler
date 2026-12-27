# Changelog of the template

A store copies this template once: later versions do not reach it. `version` in `package.json` is the version it started from. For each newer version, this file says what a store should copy by hand, and why. What is in the `@modulerjs` packages comes with their updates and is not here.

## 1.0.0

- First version.
- The design is in `themes/`, one folder for each theme, and starts with Linen. The admin chooses the one in use, for the shop and for the emails; the page files only load the data and give it to the theme.
- The outside services are in `modules/`, one folder for each, with a sandbox per family. The admin turns them on, with the keys of their accounts.
- `moduler.json` lists the themes and the modules that come from npm, with their versions. `npm run add` and `npm run update` install them; `npm run installer`, with `infra/installer`, does it from the admin.
- The settings, the regions, the languages, the texts and the pages are in the database. `.env` only has what the server needs to start.
- `CDN` in `.env` names the CDN in front of the store. `infra/caddy/visitors` has a file for each CDN, which says how to know the address of a visitor.
- The uptime checks have an SMTP account of their own, `ALERT_SMTP_…`.
- The template has no sample product and no test: `npx @modulerjs/store-testkit` tests a store, or adds the samples to a new one, and `npx @modulerjs/theme-testkit` checks its themes.
- `npm run operator` creates an owner of the store. `medusa user` creates an account without a role, which cannot open the admin.
