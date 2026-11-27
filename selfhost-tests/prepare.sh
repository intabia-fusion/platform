#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
edition=Community
max_users=10
otp=${USE_OTP:-false}
if [ "${1:-}" = --down ] && [ "$#" -eq 1 ]; then
  export SELFHOST_TMP="$PWD/selfhost-tests/.stand" SELFHOST_ADMIN_EMAIL=admin@selfhost
  export SELFHOST_BILLING_EMAIL=billing@selfhost.test SELFHOST_ADMIN_PASSWORD=1234 SELFHOST_BILLING_PASSWORD=billing-password
  export SELFHOST_USE_OTP=false SELFHOST_BASE_URL=http://localhost:8083 COMPOSE_PROFILES=
  export ADMIN_EMAILS="$SELFHOST_ADMIN_EMAIL" BILLING_EMAILS="$SELFHOST_BILLING_EMAIL"
  export ADMIN_PASSWORD="$SELFHOST_ADMIN_PASSWORD" BILLING_PASSWORD="$SELFHOST_BILLING_PASSWORD"
  docker compose --project-name sanity -f tests/docker-compose.yaml -f tests/docker-compose.purepg.yaml -f tests/docker-compose.mail.yaml -f selfhost-tests/docker-compose.self-host.yaml -f selfhost-tests/docker-compose.yaml --profile payments stop
  exit 0
fi
case "${1:-}" in
  --*)
    echo 'Usage: prepare.sh [positive limit | --down]' >&2
    exit 1
    ;;
esac
if [ "$#" -eq 1 ]; then
  max_users=$(node -e 'const s = process.argv[1]; const n = Number(s); if (!/^\d+$/.test(s) || !Number.isSafeInteger(n) || n < 1) process.exit(1); process.stdout.write(String(n))' -- "$1") || {
    echo 'Corporate limit must be a positive safe integer' >&2
    exit 1
  }
  edition=Corporate
elif [ "$#" -ne 0 ]; then
  echo 'Usage: prepare.sh [positive limit | --down]' >&2
  exit 1
fi
if [ "$otp" != true ] && [ "$otp" != false ]; then
  echo 'USE_OTP must be true or false' >&2
  exit 1
fi

SELFHOST_TMP="$PWD/selfhost-tests/.stand"
mkdir -p "$SELFHOST_TMP"
export SELFHOST_TMP DOCKER_NAMESPACE="foundation-selfhost-tests-$$" DOCKER_TAG=latest COMPOSE_PROFILES=
export SELFHOST_BASE_URL=http://localhost:8083 SELFHOST_MAILPIT_URL=http://localhost:8025
export SELFHOST_ADMIN_EMAIL=admin@selfhost SELFHOST_ADMIN_PASSWORD=1234
export SELFHOST_BILLING_EMAIL=billing@selfhost.test SELFHOST_BILLING_PASSWORD=billing-password
export SELFHOST_OWNER_EMAIL=owner@selfhost.test SELFHOST_OWNER_PASSWORD=1234
export DB_PG_URL=postgresql://postgres:postgres@postgres:5433/postgres
export DB_PURE_PG_URL="$DB_PG_URL"
# The shipped self-host overlay interpolates these; it is listed first so the test overrides win.
export ADMIN_EMAILS="$SELFHOST_ADMIN_EMAIL" BILLING_EMAILS="$SELFHOST_BILLING_EMAIL"
export ADMIN_PASSWORD="$SELFHOST_ADMIN_PASSWORD" BILLING_PASSWORD="$SELFHOST_BILLING_PASSWORD"
compose=(docker compose --project-name sanity -f tests/docker-compose.yaml -f tests/docker-compose.purepg.yaml -f tests/docker-compose.mail.yaml -f selfhost-tests/docker-compose.self-host.yaml -f selfhost-tests/docker-compose.yaml)

openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out "$SELFHOST_TMP/private.pem" 2>/dev/null
openssl pkey -in "$SELFHOST_TMP/private.pem" -pubout -out "$SELFHOST_TMP/public.pem" 2>/dev/null
export LICENSE_PUBLIC_KEY
LICENSE_PUBLIC_KEY=$(openssl base64 -A -in "$SELFHOST_TMP/public.pem")
license_payload="{\"maxUsers\":$max_users,\"canRunPayment\":false}"
payload=$(printf '%s' "$license_payload" | openssl base64 -A | tr '+/' '-_' | tr -d '=')
signature=$(printf '%s' "$license_payload" | openssl dgst -sha256 -sign "$SELFHOST_TMP/private.pem" | openssl base64 -A | tr '+/' '-_' | tr -d '=')
corporate_license="$payload.$signature"
rm "$SELFHOST_TMP/private.pem" "$SELFHOST_TMP/public.pem"
sed -e 's/server payment:4044/server 127.0.0.1:9/' -e 's/server tbank-subscriptions:4042/server 127.0.0.1:9/' tests/nginx.conf > "$SELFHOST_TMP/nginx.conf"

pnpm docker

tool_env=(
  "ACCOUNT_DB_URL=postgresql://postgres:postgres@localhost:5433/postgres"
  "DB_URL=postgresql://postgres:postgres@localhost:5433/postgres"
  "SERVER_SECRET=secret" "ACCOUNTS_URL=$SELFHOST_BASE_URL/_account" "PLATFORM_URL=$SELFHOST_BASE_URL"
  "STORAGE_CONFIG=datalake|$SELFHOST_BASE_URL/_datalake" "QUEUE_CONFIG=localhost:19093;-staging"
  'REGION_CONFIG_JSON={"regions":{"":{"transactors":[{"external":"ws://localhost:8083/_tr0","internal":"ws://localhost:8083/_tr0"}],"collaborators":[{"external":"ws://localhost:8083/_cl0","internal":"ws://localhost:8083/_cl0"}]}}}'
  "MODEL_VERSION=$(node common/scripts/show_version.js)"
)

echo "$edition USE_OTP=$otp"
export SELFHOST_USE_OTP="$otp" LICENSE_KEY=
if [ "$edition" = Corporate ]; then
  export LICENSE_KEY="$corporate_license"
fi
"${compose[@]}" --profile payments down --volumes --remove-orphans
"${compose[@]}" up -d --force-recreate --remove-orphans
running=$("${compose[@]}" ps --services --status running)
if printf '%s\n' "$running" | grep -Eq '^(payment|tbank-subscriptions)$'; then
  echo 'Payment service unexpectedly running' >&2
  exit 1
fi
for attempt in $(seq 1 120); do
  response=$(curl -fsS --max-time 2 -H 'Content-Type: application/json' -d '{"method":"getRegionInfo","params":{}}' "$SELFHOST_BASE_URL/_account/" 2>/dev/null || true)
  if printf '%s' "$response" | node -e 'let s=""; process.stdin.on("data", c => s += c).on("end", () => { try { process.exit(Object.hasOwn(JSON.parse(s), "result") ? 0 : 1) } catch { process.exit(1) } })'; then break; fi
  if [ "$attempt" = 120 ]; then echo 'Account did not start' >&2; exit 1; fi
  sleep 2
done
env "${tool_env[@]}" node dev/tool/bundle/bundle.js create-account "$SELFHOST_OWNER_EMAIL" -f Selfhost -l Owner -p "$SELFHOST_OWNER_PASSWORD"
env "${tool_env[@]}" node dev/tool/bundle/bundle.js create-workspace selfhost-ws "email:$SELFHOST_OWNER_EMAIL"
echo "Стенд доступен: $SELFHOST_BASE_URL"
echo "Почта: $SELFHOST_MAILPIT_URL"
