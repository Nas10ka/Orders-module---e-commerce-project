#!/bin/sh
# Install application dependencies in Docker and start the complete local stack.
set -eu

PROJECT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
cd "$PROJECT_DIR"

if ! command -v docker >/dev/null 2>&1; then
  printf '%s\n' 'Docker is required. Install Docker with Docker Compose, then run this script again.' >&2
  exit 1
fi

if ! docker compose version >/dev/null 2>&1; then
  printf '%s\n' 'Docker Compose v2 or newer is required.' >&2
  exit 1
fi

if ! docker info >/dev/null 2>&1; then
  printf '%s\n' 'Docker is not running or is inaccessible. Start Docker, then run this script again.' >&2
  exit 1
fi

startup_failed() {
  launcher_status=$?
  if [ "$launcher_status" -ne 0 ]; then
    printf '\n%s\n' 'Startup failed. Run docker compose logs --tail=50 from the project directory for details.' >&2
  fi
}
trap startup_failed 0

printf '\n%s\n' 'Installing locked dependencies and building the applications in Docker...'
docker compose build init api worker web

printf '\n%s\n' 'Starting MongoDB...'
docker compose up -d --wait mongo

printf '\n%s\n' 'Initializing the replica set and inserting missing sample data...'
docker compose run --rm init

printf '\n%s\n' 'Starting the API, worker and web app; waiting for readiness...'
docker compose up -d --wait api worker web

printf '\n%s\n' \
  'Orders is ready: http://localhost:5173' \
  'Sample customer: alex@example.test' \
  'API: http://localhost:3000/api' \
  'Stop from the project directory with: docker compose down' \
  'Existing orders and stock are preserved between runs.'
