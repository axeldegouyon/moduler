# Run a store

One server runs one store: `compose.yaml` starts the apps, the database, Redis and Caddy, and the tools you choose.

## Put it online

1. Point the four names of `.env` (`STORE_ADDRESS`, `ADMIN_ADDRESS`, `STATS_ADDRESS`, `MARKETING_ADDRESS`) to the server. Open ports 80 and 443 only.
2. Choose what runs beside the store with `COMPOSE_PROFILES`: `analytics,marketing,monitoring,backup`. `STORE_ADDRESS` also becomes the domain of the store config.
3. Run `npm run setup` on the server, fill in `.env`, then:

```sh
docker compose up -d --build
docker compose exec backend medusa user --email you@example.com --password "at least 12 characters"
```

4. Sign in on the admin's address and set up a second factor in your profile. Keep the recovery codes.

Caddy gets the TLS certificates by itself. `.env` holds every secret of the store: keep a copy in a password manager.

**Do not lose `MODULER_ENCRYPTION_KEY` or `RESTIC_PASSWORD`.** Without the first, operators lose their second factor and webhooks their secret. Without the second, no backup can be read.

## Update

```sh
git pull
docker compose up -d --build
```

The `migrate` service updates the database before the apps start. Renovate proposes the new versions of Moduler and of the other packages; a release waits seven days before it is proposed.

## Backups

With the `backup` profile, the databases and the uploaded files are sent every night to `RESTIC_REPOSITORY`, encrypted. Choose a place outside the server. The last backup is restored and checked on the first of each month.

| Variable | Default | Use |
|---|---|---|
| `BACKUP_AT` | `02:30` | Time of the backup, in UTC |
| `BACKUP_KEEP_DAILY`, `BACKUP_KEEP_WEEKLY`, `BACKUP_KEEP_MONTHLY` | 14, 8, 12 | How many backups are kept |

```sh
docker compose exec backup backup now
docker compose exec backup backup test
docker compose exec backup backup restore /tmp/restored
```

To restore a store, stop the apps, load the dump, then start them again:

```sh
docker compose stop backend worker storefront
docker compose exec backup backup restore /tmp/restored
docker compose exec backup sh -c 'PGPASSWORD=$MEDUSA_DB_PASSWORD pg_restore --host postgres --username medusa --dbname medusa --clean --if-exists --no-owner "$(find /tmp/restored -name medusa.dump)"'
docker compose up -d
```

The history of emails and events in ClickHouse is not backed up. Dittofeed's templates and journeys are, with its database. Uploaded files are in the same restored folder. With an S3 bucket, turn on its versioning instead.

## Watch

- **Uptime.** The `monitoring` profile checks the storefront, the backend, the callbacks and the nightly backup, and emails `ALERT_TO` through the SMTP server of `STORE_EMAIL_SMTP_HOST`, which needs its variables even when Dittofeed sends the store's emails. Its page is not public: `ssh -L 8080:localhost:8080 <server>`, then <http://localhost:8080>.
- **Errors.** Set `SENTRY_DSN` to send the errors to Sentry or a compatible tool. Personal data is removed first.
- **Alerts of the store.** An order that cannot reach the supplier, a rate that jumps or a margin that falls appears in the admin's notifications, and by email once the store sends emails.
- **Logs.** `docker compose logs backend worker`. They hold no personal data. To keep them 30 days, set `LOG_DRIVER=journald` in `.env` and `MaxRetentionSec=30day` in `/etc/systemd/journald.conf`.

## Operators

- A forgotten password: the sign-in page of the admin sends a link, once the store sends emails.
- A lost second factor: use a recovery code. Without one, delete the user and create a new one with `medusa user`.
- Moduler logs who changed what in its own screens: search the logs for `Admin change`.

## How long data is kept

A job deletes expired data every night. The periods are in `retention` in the store config, or in the variables `STORE_RETENTION_…`.

Orders are kept until you decide otherwise. To delete them at the end of their legal retention:

```sh
STORE_RETENTION_ORDERS_AUTOMATIC=true
STORE_RETENTION_ORDERS_YEARS=10
```

An order goes that many full years after its last change, with its payments, returns, withdrawals, reviews and supplier orders. The guest customer behind it goes too when nothing else refers to them. Commissions stay. **A deleted order cannot be brought back, except from a backup**: check the period of your country with an accountant first. Ten years is the French rule for accounting records.

## Pictures and exports

Without a bucket, uploaded pictures stay on the server and the storefront serves them. The exports of Medusa's admin need a private place: set the `S3_*` variables before you use them.

## Limits

| Limit | What to do |
|---|---|
| The rate limiter counts in one process | Run one `backend`, or limit the requests in Caddy |
| Visitors behind one address share a limit | Raise `STORE_SECURITY_REQUESTS_PER_MINUTE`. Two runs of `npm run e2e` within a minute also reach it |
| The sandbox supplier lives in the memory of one process | Use it in development only |
| Several stores never share a stack | Run one server or one Compose project per store |
