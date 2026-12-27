# Changelog of the template

A store copies this template once: later versions do not reach it. `version` in `package.json` is the version it started from. For each newer version, this file says what a store should copy by hand, and why. What is in the `@modulerjs` packages comes with their updates and is not here.

## 1.0.0

- First version.
- The design is in `local/themes/`, one folder for each theme. It is empty at first: `./moduler setup` and `./moduler deploy` download Linen, and Git leaves it out. The admin chooses the one in use, for the shop and for the emails; the page files only load the data and give it to the theme.
- `local/` holds what belongs to the store: `themes/`, `modules/`, and private files, which Git and the images leave out.
- The outside services are in `local/modules/`, one folder for each. It is empty at first: `./moduler setup` and `./moduler deploy` ask which ones to download, and Git leaves them out. The admin turns them on, with the keys of their accounts.
- `./moduler`, whose code is in `cli/`, holds every command of the store. On a server, it needs neither a build nor the packages of the apps.
- `./moduler add`, `update` and `remove` change the themes and the modules, from npm or from a `.zip` file; `./moduler installer`, with `infra/installer`, does it from the admin. `./moduler on` and `off` turn a module on and off, and `./moduler pack` makes the `.zip` file of yours.
- The variables that a module or a theme asks for in its `.env.example` go to `.env`. The containers read them in `.store/modules.env` and `.store/themes.env`.
- The stack only holds the store. A tool that you host, such as Umami or Dittofeed, has a server and backups of its own.
- The settings, the regions, the languages, the texts and the pages are in the database. `.env` only has what the server needs to start.
- `CDN` in `.env` names the CDN in front of the store. `infra/caddy/visitors` has a file for each CDN, which says how to know the address of a visitor.
- The uptime checks have an SMTP account of their own, `ALERT_SMTP_…`.
- The template has no sample product and no test: `npx @modulerjs/store-testkit` tests a store, or adds the samples to a new one, and `npx @modulerjs/theme-testkit` checks its themes.
- `./moduler import` and `./moduler export` move the products, the pages and the customers, or one of the three.
- `DATABASE_URL` is empty for the PostgreSQL that runs in Docker, on a computer and on a server. Set it for a server of your own.
- `npm run operator` creates an owner of the store. `medusa user` creates an account without a role, which cannot open the admin.
