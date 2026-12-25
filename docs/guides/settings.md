# Change the settings of a store

A setting has a value in `store/store.config.ts`, a default in Moduler, or a variable in `.env`. The variable wins, so the same images can serve several stores.

## With a variable

The name is `STORE_`, then the path of the setting in capitals:

| Setting | Variable |
|---|---|
| `identity.name` | `STORE_IDENTITY_NAME="Harbour Lane"` |
| `returns.windowDays` | `STORE_RETURNS_WINDOW_DAYS=30` |
| `locales` | `STORE_LOCALES=en,fr,es,de` |
| `email.smtp.host` | `STORE_EMAIL_SMTP_HOST=smtp.example.com` |
| `shipping.freeOver` | `STORE_SHIPPING_FREE_OVER='{"eur":60}'` |

- `.env.example` lists every variable with its value in the starter. Uncomment the ones you change.
- An empty variable changes nothing. `none` empties a list.
- A wrong value stops the backend and the storefront at start, with the name of the variable.
- None of these variables is a secret: some reach the browser. Secrets have their own variables, at the top of `.env.example`.

Apply a change on a server with `docker compose up -d`. No image is built again.

| Change | Also needed |
|---|---|
| Regions, countries, languages, payment providers, supplier name | In development, `npm run configure`. Compose runs it at every start |
| A language the images do not have | See [Languages](languages.md), then `npm run deploy` |
| `IMAGE_HOSTS` | `npm run deploy` |

## Cache of the catalog

The storefront keeps its pages until the catalog changes, so it reads the backend rarely. The backend can also keep its own answers about products, categories and regions, in Redis. It helps a store with many products, or whose products change often.

| Variable | Default | Use |
|---|---|---|
| `STORE_CACHE_CATALOG` | `false` | Turns this cache on. It needs `REDIS_URL`, which Compose sets |
| `STORE_CACHE_CATALOG_SECONDS` | `300` | How long an answer is kept when nothing says that it changed |

- A change in the admin or an import clears it at once, prices and sales included. A sale that starts or ends by its date shows after this time at most, and so does a restored backup.
- Carts, stock, payments, orders, customers and the rights of operators are never kept. The price of a cart is always read from the database.
- Medusa still marks this cache as work in progress, so it is off until you need it.

On our development computer, with the sample products and ten visitors at a time, a list of products takes 80 ms instead of 210, and a product 68 ms instead of 178. Categories gain a quarter, regions nothing.

## In a page

A page shows the current value of a setting with `<Setting name="returns.windowDays" />`, so that a legal text never contradicts the store. It works for the settings of `identity`, `returns`, `links`, `affiliates`, `lifecycle`, `subscriptions`, `consent`, `retention` and `security` that are one number or one text.

## Several stores with the same images

Each store keeps its own server or Compose project, its own `.env` and its own data. What differs in `.env` is `COMPOSE_PROJECT_NAME`, the addresses, the ports, the secrets and the `STORE_…` variables. Pages, colours and the pictures of the theme are in the images: stores that differ there need their own copy of the starter. Products are in the database of each store.
