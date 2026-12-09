#!/bin/sh
# Creates one role and one database per service (ADR-06). Safe to run on every `up`: anything
# that already exists is left alone, so a service added later gets its database without wiping
# the volume. Runs from the one-shot `postgres-init` container (PGHOST, PGUSER, PGPASSWORD set).
# Each role's password is DB_PASSWORD_<database> (the test server's .env.prod), or in dev its
# own name. It is set again on every run, so a changed password takes effect at the next `up`.
set -eu
for db in $SERVICE_DATABASES; do
  password=$(printenv "DB_PASSWORD_$db" || true)
  psql -v ON_ERROR_STOP=1 -v db="$db" -v password="${password:-$db}" --dbname postgres -q <<'SQL'
SELECT format('CREATE ROLE %I LOGIN', :'db')
 WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'db') \gexec
SELECT format('ALTER ROLE %I PASSWORD %L', :'db', :'password') \gexec
SELECT format('CREATE DATABASE %I OWNER %I', :'db', :'db')
 WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'db') \gexec
SQL
  echo "database $db ready"
done
