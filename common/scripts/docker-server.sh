#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/../.."

if (( $# != 0 )); then
  echo "Usage: pnpm -w docker-server" >&2
  exit 2
fi

pnpm -w docker:build --force --to @hcengineering/pod-server --to @hcengineering/pod-account
[[ -s pods/server/bundle/model.json ]]
docker compose -f ./dev/docker-compose.yaml up -d --no-deps --force-recreate transactor account
