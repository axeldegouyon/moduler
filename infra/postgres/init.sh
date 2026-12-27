#!/bin/sh
# Create the database of the store, with an owner that sees no other one. Runs once, when the
# volume is empty.
set -eu

psql --username "$POSTGRES_USER" --set ON_ERROR_STOP=1 --set password="$MEDUSA_DB_PASSWORD" <<'SQL'
CREATE ROLE medusa LOGIN PASSWORD :'password';
CREATE DATABASE medusa OWNER medusa;
REVOKE ALL ON DATABASE medusa FROM PUBLIC;
SQL
