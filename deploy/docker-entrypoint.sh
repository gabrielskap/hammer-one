#!/bin/sh
set -eu

if [ "${HAMMER_RUN_MIGRATIONS:-1}" = "1" ]; then
  node server/dist/server/src/migrate.js
fi

exec "$@"
