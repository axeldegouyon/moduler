# Run a store

One server runs one store: `compose.yaml` starts the apps, the database, Redis and Caddy, and the tools you choose.

## Put it online

The server needs Docker with Compose, Git and Node.js 22.23.4 or later.

1. Point the names of the store to the server: the store, the admin, and one for Umami and for Dittofeed if you use them. Open ports 80 and 443 only.
2. Clone the repository of the store on the server, then:

```sh
npm run tools     # installs the commands of Moduler, and nothing else
npm run deploy
```

| Choice | What happens |
|---|---|
| Deploy with the existing `.env` | The database is kept, or created. When it is empty, a backup can be restored; without one, it asks for the store, its company and the first operator |
| Change the configuration | Changes `.env` one section at a time, then applies it. The data stays. The [settings of the store](settings.md) are in its admin |
| Create a new store | Asks for the company, domains, database, tools, emails, campaigns, analytics, payments, first operator and sample products. On a server that already has a store, it saves `.env` and all the data in `.store/backups`, asks for the address of that store, then replaces both |

3. Sign in on the admin's address and set up a second factor in your profile. Keep the recovery codes.

Caddy gets the TLS certificates by itself. `.env` holds every secret of the store: keep a copy in a password manager. The password of the operator is not in it.

**Do not lose `MODULER_ENCRYPTION_KEY` or `RESTIC_PASSWORD`.** Without the first, operators lose their second factor and webhooks their secret. Without the second, no nightly backup can be read.

### Without questions

`npm run deploy -- --no-questions` takes the answers from environment variables: every variable of `.env.example`, and those below. It stops and names the one that is missing.

| Variable | Value |
|---|---|
| `MODULER_ACTION` | `deploy` (default), `configure` or `create` |
| `MODULER_STORE_NAME`, `MODULER_SUPPORT_EMAIL` | The name of a new store, and the email customers write to |
| `MODULER_COMPANY_NAME`, `MODULER_COMPANY_ADDRESS`, `MODULER_COMPANY_COUNTRY` | Its company, which the legal pages show. The country has two letters, such as `fr` |
| `MODULER_OPERATOR_EMAIL`, `MODULER_OPERATOR_PASSWORD` | The first operator |
| `MODULER_SAMPLE_PRODUCTS` | `yes` or `no` (default) |
| `MODULER_RESTORE` | For an empty database: `latest`, or a folder of `.store/backups` |
| `MODULER_REPLACE_STORE` | The address of the store whose data is deleted (`STORE_ADDRESS`) |

### With a database of your own

Set `EXTERNAL_DATABASE_URL`. The nightly backup covers it. Its server must accept connections from this one, with TLS (`?sslmode=require`).

## Update

```sh
npm run update
```

It saves the databases, moves to the last commit of the main branch, gets the images, updates the database, and starts the store. When the new version does not answer, the previous one comes back, with its images and its settings. The database keeps the changes: every version of Moduler works with the database of the next one. The last three of these backups stay on the server.

### Automatic updates

GitHub can test each change of the main branch, build its images and update the server:

1. On the server, allow a key that can only do this: start an update, to a commit of the main branch. The line goes in `~/.ssh/authorized_keys`, with the folder of your store:

```
restrict,command="cd /srv/store && npm run --silent update -- \"$SSH_ORIGINAL_COMMAND\"" ssh-ed25519 AAAA…
```

2. On GitHub, create the environment `production` with these secrets, and a required reviewer if you want to approve each update:

| Secret | Value |
|---|---|
| `DEPLOY_HOST`, `DEPLOY_USER` | The server, and its user |
| `DEPLOY_KEY` | The private part of the key |
| `DEPLOY_KNOWN_HOSTS` | What `ssh-keyscan <server>` prints, checked against the server's own key |

3. Set the variable `DEPLOY` of the repository to `true`.
4. On the server, set `IMAGE_PREFIX=ghcr.io/<owner>/<repository>` in `.env`, in lower case. If the images are private, run `docker login ghcr.io` once, with a token that can only read packages.

The images are for x86-64 servers. On an ARM server, leave `IMAGE_PREFIX` empty: it builds its own.

## Backups

With the `backup` tool, the databases and the uploaded files are sent every night to `RESTIC_REPOSITORY`, encrypted. Choose a place outside the server. The last backup is restored and checked on the first of each month.

| Variable | Default | Use |
|---|---|---|
| `BACKUP_AT` | `02:30` | Time of the backup, in UTC |
| `BACKUP_KEEP_DAILY`, `BACKUP_KEEP_WEEKLY`, `BACKUP_KEEP_MONTHLY` | 14, 8, 12 | How many backups are kept |

| Command | Use |
|---|---|
| `docker compose exec backup backup now` | A backup outside the server, now |
| `docker compose exec backup backup test` | Restores the last one apart, and counts its orders |
| `npm run backup` | A copy of `.env` and the data in `.store/backups`, on this server. It is not encrypted |
| `npm run restore latest` | Puts back the last nightly backup |
| `npm run restore <folder>` | Puts back a folder of `.store/backups` |

A restoration saves the current data first, then asks for the name of the store.

To move to another server, copy `.env` there, run `npm run deploy` and choose the last nightly backup.

The history of emails and events in ClickHouse is not backed up. Dittofeed's templates and journeys are, with its database. With an S3 bucket, turn on its versioning: its files are not in the backups.

## Watch

- **Uptime.** The `monitoring` profile checks the storefront, the backend, the callbacks and the nightly backup, and emails `ALERT_TO` through the SMTP server of `STORE_EMAIL_SMTP_HOST`, which needs its variables even when Dittofeed sends the store's emails. Its page is not public: `ssh -L 8080:localhost:8080 <server>`, then <http://localhost:8080>.
- **Errors.** Set `SENTRY_DSN` to send the errors to Sentry or a compatible tool. Personal data is removed first.
- **Alerts of the store.** An order that cannot reach the supplier, a rate that jumps or a margin that falls appears in the admin's notifications, and by email once the store sends emails.
- **Logs.** `docker compose logs backend worker`. They hold no personal data. To keep them 30 days, set `LOG_DRIVER=journald` in `.env` and `MaxRetentionSec=30day` in `/etc/systemd/journald.conf`.

## Operators

Owners invite the others in **Store operations**, **Accounts**. The person gets an email, chooses a password, then sets up a second factor.

| Role | Can do |
|---|---|
| Owner | Everything |
| Manager | Everything, except accounts, settings and suppliers |
| Support | Orders and customers. Products, stock and promotions can be read, because the screens of an order need them |

- The server checks the role at each request, so a change works at once. Medusa's menu shows the same entries to everybody: a page that a role cannot open says so.
- The store always keeps one owner at least.
- Without emails, the invitation cannot be sent. Create an owner from the server instead, as below.
- A forgotten password: the sign-in page of the admin sends a link, once the store sends emails.
- A lost second factor: use a recovery code. Without one, an owner removes the account and invites the person again. For the last owner, create another one on the server, sign in with it, and remove the first:

```sh
OPERATOR_EMAIL=new@example.com OPERATOR_PASSWORD=… docker compose run --rm -e OPERATOR_EMAIL -e OPERATOR_PASSWORD migrate medusa exec ./src/scripts/operator.js
```

`medusa user` creates an account without a role, which the admin refuses.

### Who did what

- **Activity log**: every change made in the admin, in the screens of Moduler and of Medusa, with its author, and those that were refused. It names the fields that changed. Values are kept only when they are about nobody.
- **Accounts**, **Sign-ins**: the sign-ins of operators, customers and affiliates, and the attempts that failed, with the address and the browser.

Nobody can change these logs, not even an owner. They are deleted after a year and after 6 months; both periods are in **Store settings**, **How long data is kept**.

### Repeated attempts

After 5 failures, each new attempt waits longer: 5 seconds at first, 15 minutes at most. The count starts again after an hour without a failure. Failures are counted per address and per email. An email never locks an account: when the failures on it come from many addresses, answers are only slower, by 10 seconds at most, so nobody can keep an operator out.

## How long data is kept

A job deletes expired data every night. The periods are in the admin, under **Store settings**, **How long data is kept**.

Orders are kept until you decide otherwise. To delete them at the end of their legal retention, give the number of years there and tick **Delete old orders for good, every night**.

An order goes that many full years after its last change, with its payments, returns, withdrawals, reviews and supplier orders. The guest customer behind it goes too when nothing else refers to them. Commissions stay. **A deleted order cannot be brought back, except from a backup**: check the period of your country with an accountant first. Ten years is the French rule for accounting records.

## Pictures and exports

Without a bucket, uploaded pictures stay on the server and the storefront serves them. The exports of Medusa's admin need a private place: set the `S3_*` variables before you use them.

## Limits

| Limit | What to do |
|---|---|
| The menu of the admin does not hide what a role cannot open | The pages say it, and the server refuses |
| The rate limiter counts in one process | Run one `backend`, or limit the requests in Caddy |
| Visitors behind one address share a limit | Raise `security.requestsPerMinute` in `store/store.config.ts`. Two runs of `npm run e2e` within a minute also reach it |
| The sandbox supplier lives in the memory of one process | Use it in development only |
| Several stores never share a stack | Run one server or one Compose project per store |
