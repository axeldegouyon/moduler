# Change the settings of a store

A setting has a value in `store/store.config.ts`, a default in Moduler, or a variable in `.env`. The variable wins, so the same images can serve several stores.

## With a variable

The name is `STORE_`, then the path of the setting in capitals:

| Setting | Variable |
|---|---|
| `identity.name` | `STORE_IDENTITY_NAME="Harbour Lane"` |
| `returns.windowDays` | `STORE_RETURNS_WINDOW_DAYS=30` |
| `locales` | `STORE_LOCALES=en,fr` |
| `shipping.freeOver` | `STORE_SHIPPING_FREE_OVER='{"eur":60}'` |

- `.env.example` lists every variable with its value in the starter. Uncomment the ones you change.
- An empty variable changes nothing. `none` empties a list.
- A wrong value stops the backend and the storefront at start, with the name of the variable.
- None of these variables is a secret: some reach the browser. Secrets have their own variables, at the top of `.env.example`.

Apply a change on a server with `docker compose up -d`. No image is built again.

| Change | Also needed |
|---|---|
| Regions, countries, payment providers, supplier name | In development, `npm run seed`. Compose runs it at every start |
| A new language | Its pages in `store/content/`, its texts in `store/messages/`, its products in `store/catalog.json`, then `docker compose up -d --build` |
| `IMAGE_HOSTS` | `docker compose up -d --build` |

## In a page

A page shows the current value of a setting with `<Setting name="returns.windowDays" />`, so that a legal text never contradicts the store. It works for the settings of `identity`, `returns`, `links`, `affiliates`, `lifecycle`, `subscriptions`, `consent`, `retention` and `security` that are one number or one text.

## Several stores with the same images

Each store keeps its own server or Compose project, its own `.env` and its own data. What differs in `.env` is `COMPOSE_PROJECT_NAME`, the addresses, the ports, the secrets and the `STORE_…` variables. Products, pages, colours and pictures are in the images: stores that differ there need their own copy of the starter.

## Add a language

The interface, the pages, the products and the emails sent by SMTP exist in English and French. For another language, such as German:

1. Add `de` to `locales`.
2. Copy `store/content/en/` to `store/content/de/` and `store/messages/en.ts` to `store/messages/de.ts`, translate them, and add the new messages where `en` and `fr` are listed.
3. In `store/catalog.json`, add `de` to the `translations` of each product, category and option, and to `words`. A text without a translation shows in the default language.
4. Give the emails their German words: see the [emails guide](emails.md).
5. Run `npm test`, which names every missing translation, then `npm run seed`.
