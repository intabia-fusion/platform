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
chart="$(cd "$(dirname "$0")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
render() { helm template platform-base "$chart" -n platform-base "$@"; }
render > "$tmp/default.yaml"
grep -q 'exporters: \[prometheus\]' "$tmp/default.yaml"
grep -q 'processors: \[filter/traces\]' "$tmp/default.yaml"
if grep -q 'OPENOBSERVE_AUTHORIZATION' "$tmp/default.yaml"; then exit 1; fi
args=(--set-string 'monitoring-openobserve.endpoint=https://example.invalid/api/default' --set-string 'monitoring-openobserve.authSecret=otel-auth')
render "${args[@]}" > "$tmp/on.yaml"
grep -q 'endpoint: "https://example.invalid/api/default"' "$tmp/on.yaml"
grep -Fq 'Authorization: "${env:OPENOBSERVE_AUTHORIZATION}"' "$tmp/on.yaml"
awk '
  /^# Source: platform-base\/templates\/otel-collector.yaml$/ { doc = 1; next }
  doc && /^kind: ConfigMap$/ { cm = 1; next }
  doc && cm && /^---$/ { exit }
  doc && cm { print }
' "$tmp/on.yaml" > "$tmp/collector-config.yaml"
if grep -q 'otel-auth\|OTLP_AUTHORIZATION\|Basic ' "$tmp/collector-config.yaml"; then exit 1; fi
grep -q 'name: "otel-auth"' "$tmp/on.yaml"
grep -q 'key: "OTLP_AUTHORIZATION"' "$tmp/on.yaml"
grep -q 'exporters: \[prometheus, otlp_http/openobserve\]' "$tmp/on.yaml"
[ "$(grep -c 'exporters: \[otlp_http/openobserve\]' "$tmp/on.yaml")" -eq 2 ]
if grep -q 'processors: \[filter/traces\]\|processors: \[filter/logs\]\|Basic ' "$tmp/on.yaml"; then exit 1; fi
render "${args[@]}" --set metrics.enabled=false > "$tmp/no-prom.yaml"
grep -q 'name: otel-collector$' "$tmp/no-prom.yaml"
grep -q 'OTEL_EXPORTER_OTLP_ENDPOINT: "http://otel-collector.platform-base.svc.cluster.local:4318"' "$tmp/no-prom.yaml"
[ "$(grep -c 'exporters: \[otlp_http/openobserve\]' "$tmp/no-prom.yaml")" -eq 3 ]
if grep -q 'name: prometheus$' "$tmp/no-prom.yaml"; then exit 1; fi
render --set metrics.enabled=false > "$tmp/off.yaml"
if grep -q 'name: otel-collector$\|OTEL_EXPORTER_OTLP_ENDPOINT:' "$tmp/off.yaml"; then exit 1; fi
render "${args[@]}" --set-string 'monitoring-openobserve.authSecretKey=custom-key' > "$tmp/custom-key.yaml"
grep -q 'key: "custom-key"' "$tmp/custom-key.yaml"
if render "${args[@]}" --set-string 'monitoring-openobserve.authSecretKey=' > "$tmp/no-key.yaml" 2>&1; then exit 1; fi
if render --set-string 'monitoring-openobserve.endpoint=https://example.invalid/api/default' > "$tmp/no-secret.yaml" 2>&1; then exit 1; fi
echo 'OpenObserve endpoint render checks passed'
