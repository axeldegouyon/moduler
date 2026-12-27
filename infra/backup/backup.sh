#!/bin/sh
# Back up the databases, the uploaded files, the themes and the modules, encrypted, to a place off
# the server.
#
# Usage: backup now | test | restore <folder> | schedule | state | used | code | export |
#        import [latest]
#   now       back up, then forget what is older than the retention
#   test      restore the last backup into a temporary Postgres and count the orders
#   restore   write the last backup to a folder of the container
#   schedule  back up every day at BACKUP_AT (UTC), and test on the first of the month
#
# Used by the `moduler` commands, which exchange tar archives through the input and output:
#   state     print how many products and operators the store has
#   used      print the folder of each module that is turned on, and of the theme in use
#   code      write the themes and the modules of the last backup
#   export    write the databases, and the uploaded files with "all"
#   import    load an archive of export, or the last backup, and write its uploaded files
set -eu

at=${BACKUP_AT:-02:30}

work=$(mktemp -d)
# Always the same path, so that restic compares a dump with the one of the day before.
dumps=/tmp/dumps
server="$work/postgres"
trap 'pg_ctl --pgdata "$server" --mode immediate stop >/dev/null 2>&1 || true; rm -rf "$work" "$dumps"' EXIT
export RESTIC_CACHE_DIR=/tmp/restic-cache

# Tell the uptime checks how a job went.
report() {
  [ -n "${BACKUP_REPORT_TOKEN:-}" ] || return 0
  wget --quiet --output-document /dev/null --timeout 10 --post-data '' \
    --header "Authorization: Bearer $BACKUP_REPORT_TOKEN" \
    "http://gatus:8080/api/v1/endpoints/jobs_backup/external?success=$1" || true
}

# The address of a database. The store's own may be on another server.
address() {
  case "$1" in
    medusa) echo "$MEDUSA_DATABASE_URL" ;;
    umami) echo "postgres://umami:$UMAMI_DB_PASSWORD@postgres:5432/umami" ;;
    dittofeed) echo "postgres://dittofeed:$DITTOFEED_DB_PASSWORD@postgres:5432/dittofeed" ;;
  esac
}

databases="medusa umami dittofeed"

# The databases of tools that never started are empty, and that is fine.
dump() {
  mkdir -p "$dumps"
  for name in $databases; do
    pg_dump --format custom --file "$dumps/$name.dump" "$(address "$name")"
  done
}

query() { psql --tuples-only --no-align --command "$1" "$(address medusa)"; }

state() {
  if [ "$(query "SELECT to_regclass('public.user') IS NOT NULL AND to_regclass('public.product') IS NOT NULL")" = t ]; then
    query 'SELECT (SELECT count(*) FROM product WHERE deleted_at IS NULL) || chr(32) || (SELECT count(*) FROM "user" WHERE deleted_at IS NULL)'
  else
    echo "0 0"
  fi
}

# The module "payment:payPal" is in the folder "local/modules/payment-pay-pal".
used() {
  query "SELECT 'local/modules/' || lower(regexp_replace(replace(key, ':', '-'), '([A-Z])', '-\\1', 'g'))
    FROM store_module WHERE is_active AND deleted_at IS NULL
    UNION ALL SELECT 'local/themes/' || (value->>'theme') FROM store_setting WHERE key = 'setup'"
}

# A backup made by a version of the store that did not save them has none.
code() {
  mkdir -p "$work/restored/store"
  restic restore latest --quiet --host store --include /store --target "$work/restored" >&2
  tar -c -C "$work/restored/store" .
}

export_data() {
  dump
  # tar only takes one folder, so the uploaded files are linked in it.
  [ "${1:-databases}" != all ] || ln -s /uploads "$dumps/uploads"
  tar -c -h -C "$dumps" .
}

import_data() {
  mkdir "$work/data" "$work/data/uploads"
  if [ "${1:-}" = latest ]; then
    restic restore latest --quiet --host store --target "$work/restored" >&2
    # The archive has the paths of the container that made it.
    mv "$work/restored$dumps"/*.dump "$work/data"
    [ ! -d "$work/restored/uploads" ] || mv "$work/restored/uploads"/* "$work/data/uploads" 2>/dev/null || true
  else
    tar -x -C "$work/data"
  fi
  for name in $databases; do
    [ -f "$work/data/$name.dump" ] || continue
    pg_restore --clean --if-exists --no-owner --exit-on-error \
      --dbname "$(address "$name")" "$work/data/$name.dump" >&2
  done
  tar -c -C "$work/data/uploads" .
}

backup() {
  restic cat config >/dev/null 2>&1 || restic init
  dump
  restic backup --quiet --host store --exclude node_modules "$dumps" /uploads /store
  restic forget --quiet --host store --group-by host --prune \
    --keep-daily "${BACKUP_KEEP_DAILY:-14}" --keep-weekly "${BACKUP_KEEP_WEEKLY:-8}" \
    --keep-monthly "${BACKUP_KEEP_MONTHLY:-12}"
}

check() {
  restic check --quiet
  restic restore latest --quiet --host store --target "$work/restored"
  initdb --pgdata "$server" --auth trust --username postgres --no-locale >/dev/null 2>&1
  pg_ctl --pgdata "$server" --wait --log "$work/log" \
    --options "-c listen_addresses= -c unix_socket_directories=$work" start >/dev/null
  createdb --host "$work" --username postgres medusa
  file=$(find "$work/restored" -name medusa.dump)
  pg_restore --host "$work" --username postgres --dbname medusa --no-owner --exit-on-error "$file"
  orders=$(psql --host "$work" --username postgres --dbname medusa --tuples-only --no-align \
    --command 'SELECT count(*) FROM "order"')
  pg_ctl --pgdata "$server" stop >/dev/null
  echo "The last backup can be restored; it holds $orders orders."
}

# Run in a new shell, because `set -e` has no effect on the left of `||`.
run() {
  if "$0" "$1"; then
    touch /state/last-success
    report true
  else
    echo "The $1 of the backup failed" >&2
    report false
  fi
}

case "${1:-}" in
  now) backup ;;
  test) check ;;
  restore) restic restore latest --host store --target "$2" ;;
  state) state ;;
  used) used ;;
  code) code ;;
  export) export_data "${2:-}" ;;
  import) import_data "${2:-}" ;;
  schedule)
    # Seconds since midnight; the leading zeros would mean an octal number.
    hours=${at%:*} minutes=${at#*:}
    start=$((${hours#0} * 3600 + ${minutes#0} * 60))
    while true; do
      now=$(date +%s)
      wait=$(((86400 + start - now % 86400) % 86400))
      # At least a minute, so that a run that ends within its own minute does not start again.
      sleep $((wait > 60 ? wait : wait + 86400))
      run now
      [ "$(date +%d)" != 01 ] || run test
    done
    ;;
  *)
    echo "Usage: backup now | test | restore <folder> | schedule | state | used | code | export | import" >&2
    exit 64
    ;;
esac
