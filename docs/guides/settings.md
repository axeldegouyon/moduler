# Change the settings of a store

Each setting has one place, chosen by who changes it and what it takes:

| Place | What it holds | Who changes it | When it applies |
|---|---|---|---|
| Admin, **Store settings** | Store name and company, features, shipping prices, returns, subscriptions, affiliates, reminders, invoices, margins, how long data is kept | An owner | At once |
| Admin, **Suppliers** | The suppliers, and the one that gets the orders | An owner | At once |
| `store/store.config.ts` | Id of the store, languages, regions with their currency and VAT, security limits, cache | A developer: these choices go with the code and the pages | With the next version of the store |
| `.env` | Secrets, database, addresses, and the services in use with their accounts | Whoever runs the server | At the next start |

A setting is never in two places, so nothing has to say which one wins.

## In the admin

Open **Store operations**, then **Store settings**. The settings are grouped by topic, and **Edit** opens those of a topic. **Back to default** gives a setting the value that Moduler recommends; the name and the company have none.

- All the values of a form are saved, or none: a refused one is named.
- The storefront shows the change at the next page, legal pages included. Jobs and other processes follow within 5 seconds.
- The activity log says who changed which settings.

The database holds every setting, even those nobody changed. A new store gets its name, contact and company from the questions of `npm run deploy`, or samples in development, and the defaults of Moduler for the rest. An update adds the new settings with their default, and leaves the others alone.

### Features

| Feature | When you turn it off |
|---|---|
| Reviews | The reviews and the form disappear, and no more email asks for one. Those already written come back with the feature |
| Affiliates | Links and codes stop earning commissions. Affiliates can still sign in, and what they earned is still paid |
| Subscriptions | No new one. Each subscriber gets one last delivery, announced by email, then the subscription ends |
| One-click buy | The button disappears |

Subscriptions and one-click buy need Stripe, which saves the cards: they stay locked until its keys are on the server.

## In `.env`

`.env.example` lists every variable. Those that start with `STORE_` name the services of the store and their accounts, such as `STORE_EMAIL_SMTP_HOST=smtp.example.com`.

- An empty variable changes nothing. `none` empties a list.
- A wrong value stops the backend and the storefront at start, with the name of the variable.
- None of the `STORE_…` variables is a secret: some reach the browser.

Apply a change on a server with `docker compose up -d`. No image is built again, except for `IMAGE_HOSTS`, which needs `npm run deploy`. In development, start the store again.

## In the config file

`store/store.config.ts` explains each key. On a server, a change needs `npm run deploy`, which builds the images again. In development, run `npm run configure` after a change of regions, countries or languages.

## Cache of the catalog

The storefront keeps its pages until the catalog changes, so it reads the backend rarely. The backend can also keep its own answers about products, categories and regions, in Redis. It helps a store with many products, or whose products change often.

Set it in `store/store.config.ts`:

| Setting | Default | Use |
|---|---|---|
| `cache.catalog` | `false` | Turns this cache on. It needs `REDIS_URL`, which Compose sets |
| `cache.catalogSeconds` | `300` | How long an answer is kept when nothing says that it changed |

- A change in the admin or an import clears it at once, prices and sales included. A sale that starts or ends by its date shows after this time at most, and so does a restored backup.
- Carts, stock, payments, orders, customers and the rights of operators are never kept. The price of a cart is always read from the database.
- Medusa still marks this cache as work in progress, so it is off until you need it.

On our development computer, with the sample products and ten visitors at a time, a list of products takes 80 ms instead of 210, and a product 68 ms instead of 178. Categories gain a quarter, regions nothing.

## In a page

A page shows the current value of a setting with `{{returns.windowDays}}` in the editor of the admin, or `<Setting name="returns.windowDays" />` in a file, so that a legal text never contradicts the store. The page changes with the setting. It works for the settings of `identity`, `returns`, `links`, `affiliates`, `lifecycle`, `subscriptions`, `consent` and `retention` that are one number or one text, and for `security.customerSessionDays` and `security.affiliateSessionDays`.

## Several stores on one server

Each store has its own repository, its own images, its own `.env` and its own data. In `.env`, give each one a `COMPOSE_PROJECT_NAME`, an `IMAGE_PREFIX`, its addresses and its ports.
