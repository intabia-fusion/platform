#!/usr/bin/env bash
set -eu

# Builds every repo-owned image under one namespace; only third-party images are pulled.

: "${LICENSE_PUBLIC_KEY:?LICENSE_PUBLIC_KEY is required to build self-host images}"
: "${ADMIN_EMAILS:?ADMIN_EMAILS is required: an installation without an admin cannot be entered}"
export COMPOSE_PROFILES=
export DOCKER_NAMESPACE=foundation-selfhost DOCKER_TAG='' DOCKER_REGISTRY=''

compose=(docker compose -f ./dev/docker-compose.yaml -f ./selfhost-tests/docker-compose.self-host.yaml)

pnpm docker

"${compose[@]}" stop payment tbank-subscriptions
"${compose[@]}" up -d account
"${compose[@]}" up -d
