#!/bin/sh
# Back up the database, the uploaded files, the themes and the modules, encrypted, to a place off
# the server.
#
# Usage: backup now | test | restore <folder> | schedule | state | used | code | export |
#        import [latest]
#   now       back up, then forget what is older than the retention
#   test      restore the last backup into a temporary Postgres and count the orders
#   restore   write the last backup to a folder of the container
#   schedule  back up every day at BACKUP_AT (UTC), and test on the first of the month
#
# Used by the `moduler` commands, through the input and the output:
#   state     print how many products and operators the store has
#   used      print the folder of each module that is turned on, and of the theme in use
#   code      write the themes and the modules of the last backup, as a tar archive
#   export    write a .zip file: the files of the tar archive that comes in, then the database, and
#             the uploaded files with "all"
#   import    load a .zip file of export, or the last backup, and write its uploaded files as a tar
#             archive
set -eu

at=${BACKUP_AT:-02:30}

work=$(mktemp -d)
# Always the same path, so that restic compares the dump with the one of the day before.
dumps=/tmp/dumps
database=$DATABASE_URL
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

dump() {
  mkdir -p "$dumps"
  pg_dump --format custom --file "$dumps/database.dump" "$database"
}

query() { psql --tuples-only --no-align --command "$1" "$database"; }

state() {
  if [ "$(query "SELECT to_regclass('public.operator') IS NOT NULL")" = t ]; then
    query 'SELECT (SELECT count(*) FROM product WHERE deleted_at IS NULL) || chr(32) || (SELECT count(*) FROM operator)'
  else
    echo "0 0"
  fi
}

# The module "payment:payPal" is in the folder "local/modules/payment-pay-pal".
used() {
  query "SELECT 'local/modules/' || lower(regexp_replace(replace(key, ':', '-'), '([A-Z])', '-\\1', 'g'))
    FROM store_module WHERE is_active
    UNION ALL SELECT 'local/themes/' || (value->>'theme') FROM store_setting WHERE key = 'setup'"
}

code() {
  restic restore latest --quiet --host store --include /store --target "$work/restored" >&2
  tar -c -C "$work/restored/store" .
}

export_data() {
  dump
  set -- "${1:-database}" database.dump
  # bsdtar only takes one folder, so the uploaded files are linked in it.
  if [ "$1" = all ]; then
    ln -s /uploads "$dumps/uploads"
    set -- "$@" uploads
  fi
  shift
  # The dump and the pictures are compressed already: more effort would only take time.
  bsdtar -c -f - --format zip --options zip:compression-level=1 -L @- -C "$dumps" "$@"
}

# Replace what the database holds with a dump. It is one transaction, which only ends well when the
# whole dump was read: a backup that is damaged leaves the data as it was. Everything goes first,
# because a later version of the store or a module may have added tables that the dump lacks.
replace_database() {
  {
    cat <<'SQL'
BEGIN;
SET LOCAL client_min_messages = warning;
SELECT format('DROP SCHEMA %I CASCADE', nspname) FROM pg_namespace
  WHERE nspname = 'pgboss' OR nspname LIKE 'module\_%' \gexec
SELECT format('DROP TABLE public.%I CASCADE', relname) FROM pg_class
  WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p') AND NOT relispartition \gexec
SELECT format('DROP SEQUENCE public.%I', sequencename) FROM pg_sequences
  WHERE schemaname = 'public' \gexec
SELECT format('DROP FUNCTION %s CASCADE', p.oid::regprocedure) FROM pg_proc p
  WHERE p.pronamespace = 'public'::regnamespace
    AND NOT EXISTS (SELECT FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e') \gexec
SQL
    if pg_restore --no-owner --file - "$1"; then echo 'COMMIT;'; else echo 'THE DUMP IS DAMAGED;'; fi
  } | psql --quiet --no-psqlrc --set ON_ERROR_STOP=1 --output /dev/null "$database"
}

import_data() {
  mkdir "$work/data" "$work/data/uploads"
  if [ "${1:-}" = latest ]; then
    restic restore latest --quiet --host store --target "$work/restored" >&2
    # The archive has the paths of the container that made it.
    mv "$work/restored$dumps/database.dump" "$work/data"
    [ ! -d "$work/restored/uploads" ] || mv "$work/restored/uploads"/* "$work/data/uploads" 2>/dev/null || true
  else
    bsdtar -x -f - -C "$work/data" --exclude env --exclude 'code/*'
  fi
  replace_database "$work/data/database.dump" >&2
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
  createdb --host "$work" --username postgres store
  file=$(find "$work/restored" -name database.dump)
  pg_restore --host "$work" --username postgres --dbname store --no-owner --exit-on-error "$file"
  orders=$(psql --host "$work" --username postgres --dbname store --tuples-only --no-align \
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
