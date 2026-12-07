#!/usr/bin/env bash
#
# Copyright © 2026 Intabia Fusion.
#
# Licensed under the Eclipse Public License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License. You may
# obtain a copy of the License at https://www.eclipse.org/legal/epl-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
#
# See the License for the specific language governing permissions and
# limitations under the License.
#
# First-run bootstrap of the ClickStack on a test stand: registers the HyperDX owner and pins
# the team apiKey to clickstack.hyperdx.apiKey from values-monitoring.yaml, so the UI and the
# collector agree. Idempotent: a second run keeps the account, re-applies the key.
#
#   MONITORING_EMAIL=... MONITORING_PASSWORD=... bootstrap-monitoring.sh sanity

set -euo pipefail
STAND="${1:-sanity}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib.sh
source "$SCRIPT_DIR/lib.sh"

VALUES="$K8S_DIR/stands/$STAND/values-monitoring.yaml"
[ -f "$VALUES" ] || die "no $VALUES (STAND_MONITORING needs the stand's monitoring values)"
KEY="$(awk '/^[[:space:]]*apiKey:/{gsub(/["'"'"']/,"",$2); print $2; exit}' "$VALUES")"
[ -n "$KEY" ] || die "no clickstack.hyperdx.apiKey in $VALUES"
EMAIL="${MONITORING_EMAIL:-monitoring@fusion.localhost}"
# HyperDX validates the password: 12+ chars, lower and upper case, a digit, a special character.
PASSWORD="${MONITORING_PASSWORD:-Monitoring1!}"
NS=monitoring

APP="$(kc -n "$NS" get pods --no-headers 2>/dev/null | awk '$1 ~ /^monitoring-app-/ && $3 == "Running" {print $1; exit}')"
MONGO="$(kc -n "$NS" get pods --no-headers 2>/dev/null | awk '$1 ~ /^monitoring-mongodb-/ && $3 == "Running" {print $1; exit}')"
[ -n "$APP" ] || die "no running monitoring-app pod in $NS"
[ -n "$MONGO" ] || die "no running monitoring-mongodb pod in $NS"

kc -n "$NS" port-forward "pod/$APP" 18000:8000 >/dev/null 2>&1 &
PF_PID=$!
trap 'kill "$PF_PID" 2>/dev/null || true' EXIT

for _ in $(seq 1 30); do
  code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 3 http://127.0.0.1:18000/ 2>/dev/null || true)"
  [ -n "$code" ] && [ "$code" != "000" ] && break
  sleep 1
done

# 200/201 on the first run; 409 once the team exists. All leave a usable UI.
BODY_FILE="$(mktemp)"
trap 'kill "$PF_PID" 2>/dev/null || true; rm -f "$BODY_FILE"' EXIT
code="$(curl -sS -o "$BODY_FILE" -w '%{http_code}' --max-time 10 -X POST \
  http://127.0.0.1:18000/register/password \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\",\"confirmPassword\":\"$PASSWORD\"}" \
  2>/dev/null || true)"
log "HyperDX registration: HTTP $code ($EMAIL)"
if [ "$code" != 200 ] && [ "$code" != 201 ] && [ "$code" != 409 ]; then
  cat "$BODY_FILE" >&2
  die "HyperDX registration failed with HTTP $code"
fi

kc -n "$NS" exec "$MONGO" -- mongosh hyperdx --quiet --eval \
  "db.teams.updateMany({}, {\$set: {apiKey: \"$KEY\", collectorAuthenticationEnforced: false}})" >/dev/null
TEAMS="$(kc -n "$NS" exec "$MONGO" -- mongosh hyperdx --quiet --eval 'db.teams.countDocuments()' 2>/dev/null | tr -d '\r')"
[ "$TEAMS" = 1 ] || die "HyperDX has $TEAMS teams after registration; the owner account was not created: $(head -c 300 "$BODY_FILE")"
log "HyperDX team apiKey set; UI: kubectl -n $NS port-forward svc/monitoring-app 3000:3000"

# The collector authenticates with the chart apiKey and takes its pipeline config from the app;
# a restart makes it pick up the team key set above instead of waiting for the next reconnect.
kc -n "$NS" rollout restart deploy/monitoring-otel-collector >/dev/null
kc -n "$NS" rollout status deploy/monitoring-otel-collector --timeout=180s >/dev/null
log "otel collector restarted with the team apiKey"
