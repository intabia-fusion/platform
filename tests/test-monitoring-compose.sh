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
set -euo pipefail
cd "$(dirname "$0")"
files=(-f docker-compose.yaml -f docker-compose.purepg.yaml -f docker-compose.pgbouncer.yaml)
base=$(docker compose "${files[@]}" config --format json 2>/dev/null)
monitored=$(STAND_OTEL_LOGGER_ENABLED=true docker compose "${files[@]}" -f docker-compose.monitoring.yaml config --format json 2>/dev/null)
jq -e '.services.clickstack == null and .services.openobserve == null' <<< "$base" >/dev/null
jq -e '
  .services.openobserve == null and
  .services.clickstack.image == "clickhouse/clickstack-all-in-one:2.8.0" and
  .services.clickstack.environment.FRONTEND_URL == "http://127.0.0.1:18082" and
  any(.services.clickstack.ports[]; .host_ip == "127.0.0.1" and .published == "18082" and .target == 8080) and
  .services["clickstack-bootstrap"].network_mode == "service:clickstack" and
  .services.account.depends_on["clickstack-bootstrap"].condition == "service_completed_successfully" and
  .services.account.environment.OTEL_EXPORTER_OTLP_ENDPOINT == "http://clickstack:4318" and
  .services.front0.environment.OTEL_EXPORTER_OTLP_ENDPOINT == "http://clickstack:4318" and
  .services.account.environment.OTEL_EXPORTER_OTLP_HEADERS == "authorization=7f3c2a91-4b8e-4d2a-9c1f-6e5d8b3a2c10" and
  .services.account.environment.OTEL_LOGGER_ENABLED == "true" and
  .services.account.environment.DB_URL != null
' <<< "$monitored" >/dev/null
openobserve=$(STAND_OTEL_LOGGER_ENABLED=true docker compose "${files[@]}" -f docker-compose.openobserve.yaml config --format json 2>/dev/null)
jq -e '
  .services.clickstack == null and .services["clickstack-bootstrap"] == null and
  .services.openobserve.image == "public.ecr.aws/zinclabs/openobserve:v1.2.0" and
  any(.services.openobserve.ports[]; .host_ip == "127.0.0.1" and .published == "18082" and .target == 5080) and
  .services.account.depends_on.openobserve.condition == "service_started" and
  .services.account.environment.OTEL_EXPORTER_OTLP_ENDPOINT == "http://openobserve:5080/api/default" and
  .services.account.environment.OTEL_EXPORTER_OTLP_HEADERS == "authorization=Basic%20cm9vdEBleGFtcGxlLmNvbTpNb25pdG9yaW5nMSE%3D" and
  .services.account.environment.OTEL_LOGGER_ENABLED == "true" and
  .services.account.environment.DB_URL != null
' <<< "$openobserve" >/dev/null
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cat > "$tmp/curl" <<'EOF'
#!/bin/sh
case "$*" in
  *register/password*) printf 201 ;;
  *'Authorization: 7f3c2a91-4b8e-4d2a-9c1f-6e5d8b3a2c10'*v1/traces*) printf "${TEST_OTLP_STATUS:-200}" ;;
  *) exit 1 ;;
esac
EOF
printf '#!/bin/sh\nexit 0\n' > "$tmp/sleep"
chmod +x "$tmp/curl" "$tmp/sleep"
cat > "$tmp/mongo" <<'EOF'
#!/bin/sh
case "$*" in
  *countDocuments*) printf 1 ;;
esac
EOF
chmod +x "$tmp/mongo"
PATH="$tmp:$PATH" sh ./monitoring-bootstrap.sh >/dev/null
if TEST_OTLP_STATUS=401 PATH="$tmp:$PATH" sh ./monitoring-bootstrap.sh >/dev/null 2>&1; then
  echo 'bootstrap accepted an unauthorized OTLP receiver' >&2
  exit 1
fi
echo 'monitoring compose checks passed'
