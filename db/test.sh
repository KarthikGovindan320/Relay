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

race() {
  local campus=$1 use_lock=$2 ready outcome committed
  local args=(-v campus="$campus" -v use_lock="$use_lock" -f tests/race.sql)
  psql_db -v first=true "${args[@]}" | {
    read -r ready
    [[ $ready == ready ]]
    if outcome=$(psql_db -v first=false -v VERBOSITY=sqlstate "${args[@]}" 2>&1); then
      [[ $use_lock == true && $outcome == stale ]] || { echo "Unexpected result: $outcome" >&2; exit 1; }
    else
      [[ $use_lock == false && $outcome == *23P01 ]] || { echo "$outcome" >&2; exit 1; }
      outcome="exclusion conflict (23P01)"
    fi
    read -r committed
    [[ $committed == committed ]]
    echo "PASS $campus race, first $committed, second $outcome"
  }
}

race campus_lock true
race exclusion false
psql_db -f tests/outcome.sql
