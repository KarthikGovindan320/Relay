#!/bin/bash
set -eu
export PGDATABASE=relay_browser
createdb "$PGDATABASE"
psql -v ON_ERROR_STOP=1 -f db/001_ledger.sql >/dev/null
exec node dist/server/index.js
