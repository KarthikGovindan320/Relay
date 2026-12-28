#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")"

database="relay_test_$$_${RANDOM}_${RANDOM}"
created=no
psql_db() {
  psql -X -qAt -v ON_ERROR_STOP=1 -d "$database" "$@"
}

cleanup() {
  local result=$?
  if [[ $created == yes ]]; then
    psql -X -v ON_ERROR_STOP=1 -d postgres -c "DROP DATABASE \"$database\" WITH (FORCE)" || result=1
  fi
  exit "$result"
}
trap cleanup EXIT
trap 'exit 1' INT TERM HUP

psql -X -v ON_ERROR_STOP=1 -d postgres -c "CREATE DATABASE \"$database\" TEMPLATE template0"
created=yes
psql_db -f 001_ledger.sql
psql_db -f tests/ledger.sql | sed '/^$/d'
