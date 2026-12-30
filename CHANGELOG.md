# Changelog of the template

A store copies this template once: later versions do not reach it. `version` in `package.json` is the version it started from. For each newer version, this file says what a store should copy by hand, and why. What is in the `@moduler` packages comes with their updates and is not here.

## 1.0.0

- The design is in `local/themes/`, one folder for each theme. It is empty at first: `./moduler setup --store` and `./moduler deploy` download Linen, and Git leaves it out. The admin chooses the one in use, for the shop and for the emails; the page files only load the data and give it to the theme.
- `local/` holds everything that belongs to the store: `themes/`, `modules/`, and private files, which Git and the images leave out: the variables in `.env`, the backups in `backups/`, and what the commands keep for themselves in `state/`. Docker Compose does not find `local/.env` by itself: `docker compose --env-file local/.env …`.
- What a store does besides the essential is in `local/modules/`, one folder for each module: the kinds of product, the reviews, the promotions, the payments, the suppliers, the analytics… It is empty at first: `./moduler setup --store` asks which ones to download, and takes `product-physical` when nobody answers. Git leaves them out. The admin turns them on, with the keys of their accounts. A store needs at least one kind of product.
- The pages of the modules are written by the build of the storefront, in `src/app/[locale]/(modules)`, and what each theme shows in `apps/storefront/dist/`. `apps/admin` builds the admin with the screens of the modules, in its `dist/`, and the backend serves it. Git leaves all three out.
- A new store has no checkout, and no payment: it tells its visitors so, until its operator opens it in the settings of the admin.
- `./moduler`, whose code is in `cli/`, holds every command of the store: `./moduler --help` lists them. On a server, it needs neither a build nor the packages of the apps. `moduler.cmd` stands for it on Windows.
- `./moduler setup --server` prepares a server with Debian or Ubuntu, `./moduler setup --store` asks what the store needs and writes `local/.env`, and `./moduler deploy` starts it.
- `./moduler add`, `update` and `remove` change the themes and the modules, from npm or from a `.zip` file, with one build for everything that is named. From the admin, `infra/server/apply.mjs` does it, which systemd starts when there is something to do. `./moduler activate` and `deactivate` turn modules, themes, features, products and pages on and off, and `./moduler pack` makes the `.zip` file of a module.
- The variables that a module or a theme asks for in its `.env.example` go to `local/.env`. The containers read them in `local/state/modules.env` and `local/state/themes.env`.
- The stack only holds the store. A tool that you host, such as Umami or Dittofeed, has a server and backups of its own.
- The settings, the regions, the languages, the texts and the pages are in the database. `local/.env` only has what the server needs to start.
- The module of a CDN says, in its `visitors.json`, how to know the address of a visitor behind it. `./moduler` writes it in `local/state/visitors.env`, which Caddy reads.
- `apps/core` runs the backend with `node src/main.ts <program>`: `serve`, `prepare`, `setup`, `operator` or `command`. In `compose.yaml`, the service `prepare` updates the database before the store starts.
- The uptime checks have an SMTP account of their own, `ALERT_SMTP_…`.
- The template has no sample product and no test of the pages: they are in the folder `tests/` of Moduler Core, which tests any store in a browser, and adds the samples to a new one.
- `./moduler import` and `./moduler export` move the products, the categories, the pages and the accounts, one file for each type. `./moduler remove` deletes them, and `./moduler list` shows them.
- `./moduler backup` writes one `.zip` file with the whole store, which is not encrypted, and `./moduler restore` puts it back. `--external` does it off the server.
- Redis is needed on a server. In development, `npm run services` starts it with PostgreSQL, and an empty `REDIS_URL` runs the store without it. It keeps the answers about the catalog for five minutes at most (`CATALOG_CACHE_SECONDS`).
- `DATABASE_URL` is empty for the PostgreSQL that runs in Docker, on a computer and on a server. Set it for a server of your own.
- On your computer, `npm run setup` prepares the database and asks for the owner of the store, `npm start` builds the store and starts it, and `npm stop` stops it with PostgreSQL and Redis.
