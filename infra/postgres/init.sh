#!/bin/sh
# Create the database of the store, with an owner that sees no other one. Runs once, when the
# volume is empty.
set -eu

psql --username "$POSTGRES_USER" --set ON_ERROR_STOP=1 --set password="$DATABASE_PASSWORD" <<'SQL'
CREATE ROLE moduler LOGIN PASSWORD :'password';
CREATE DATABASE moduler OWNER moduler;
REVOKE ALL ON DATABASE moduler FROM PUBLIC;
SQL
