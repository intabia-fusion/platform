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
# See the License for the specific language governing permissions and
# limitations under the License.
#
set -euo pipefail

chart="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
turn_domain=turn.platform.intabia.ru
turn_secret=livekit-turn-tls

render() {
  helm template platform-base "$chart" -n platform-base --show-only templates/livekit.yaml \
    --set livekit.enabled=true --set livekit.egress.enabled=false --set-string livekit.keys.test=test "$@"
}

disabled="$(render)"
grep -Fq 'enabled: false' <<< "$disabled"
if grep -Eq 'IngressRouteTCP|turn-tcp' <<< "$disabled"; then
  echo 'TURN route or port rendered while disabled' >&2
  exit 1
fi

enabled="$(render --set livekit.turn.enabled=true --set-string livekit.turn.domain="$turn_domain" \
  --set-string livekit.turn.tlsSecretName="$turn_secret" \
  --set-string 'livekit.turn.allowRestrictedPeerCidrs[0]=192.0.2.1/32')"
grep -Fq 'tls_port: 5349' <<< "$enabled"
grep -Fq 'udp_port: 0' <<< "$enabled"
grep -Fq 'external_tls: true' <<< "$enabled"
grep -Fq 'allow_restricted_peer_cidrs: ["192.0.2.1/32"]' <<< "$enabled"
grep -Fq 'targetPort: turn-tcp' <<< "$enabled"
grep -Fq 'kind: IngressRouteTCP' <<< "$enabled"
grep -Fq "HostSNI(\`$turn_domain\`)" <<< "$enabled"
grep -Fq "secretName: \"$turn_secret\"" <<< "$enabled"

if output="$(render --set livekit.turn.enabled=true --set-string livekit.turn.domain="$turn_domain" 2>&1)"; then
  echo 'TURN rendered without a TLS secret' >&2
  exit 1
fi
grep -Fq 'livekit: set livekit.turn.tlsSecretName' <<< "$output"

echo 'LiveKit TURN render checks passed'
