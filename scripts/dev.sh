#!/usr/bin/env bash
# Starts Postgres + Redis, migrates, runs web + worker. Ctrl+C stops all of it, containers included.
set -euo pipefail
cd "$(dirname "$0")/.."

stop_services() {
  echo
  echo "Stopping Postgres and Redis…"
  docker compose stop >/dev/null 2>&1 || true
}
trap stop_services EXIT
trap 'exit 130' INT TERM

npm run services
npm run db:migrate
npx concurrently -k -n web,worker -c blue,magenta "next dev -p 3000" "npm run worker"
