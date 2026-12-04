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

chart="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
ns=platform-base

render() {
  local name="$1"
  shift
  helm template platform-base "$chart" -n "$ns" "$@" > "$tmp/$name.yaml"
}

fail() {
  echo "FAIL: $*" >&2
  exit 1
}

# Disabled: the backup contract mirrors the main S3 and no second silo is rendered.
render default
grep -q 'S3_BACKUP_ENDPOINT: "s3.platform-base.svc.cluster.local:9000"' "$tmp/default.yaml" ||
  fail "backup endpoint does not fall back to the main S3"
grep -q "endpointURL: 'http://s3.platform-base.svc.cluster.local:9000'" "$tmp/default.yaml" ||
  fail "postgres backup endpoint does not fall back to the main S3"
grep -q 'name: s3-backup$' "$tmp/default.yaml" && fail "s3-backup rendered while disabled"
grep -q 'S3_BACKUP_ACCESS_KEY: "minioadmin"' "$tmp/default.yaml" ||
  fail "backup access key does not fall back to the main S3"

# Internal second silo: workload, PVC, contract and postgres endpoint point at s3-backup.
render internal --set s3.backup.enabled=true --set s3.backup.accessKey=bak --set s3.backup.secretKey=bsec
grep -q 'S3_BACKUP_ENDPOINT: "s3-backup.platform-base.svc.cluster.local:9000"' "$tmp/internal.yaml" ||
  fail "backup endpoint does not point at s3-backup"
grep -q 'name: s3-backup$' "$tmp/internal.yaml" || fail "s3-backup workload missing"
grep -q 'name: s3-backup-data$' "$tmp/internal.yaml" || fail "s3-backup PVC missing"
grep -q "endpointURL: 'http://s3-backup.platform-base.svc.cluster.local:9000'" "$tmp/internal.yaml" ||
  fail "postgres backup endpoint does not point at s3-backup"
grep -q 'S3_BACKUP_ACCESS_KEY: "bak"' "$tmp/internal.yaml" || fail "backup access key not used"
grep -q 'S3_BACKUP_SECRET_KEY: "bsec"' "$tmp/internal.yaml" || fail "backup secret key not used"

# External backup: no workload, contract and postgres use the external endpoint.
render external --set s3.backup.enabled=true --set s3.backup.mode=external \
  --set s3.backup.external.endpoint=backup.example:9000 \
  --set s3.backup.external.accessKey=extak --set s3.backup.external.secretKey=extsk
grep -q 'S3_BACKUP_ENDPOINT: "backup.example:9000"' "$tmp/external.yaml" ||
  fail "external backup endpoint not published"
grep -q "endpointURL: 'http://backup.example:9000'" "$tmp/external.yaml" ||
  fail "postgres backup endpoint is not external"
grep -q 'name: s3-backup$' "$tmp/external.yaml" && fail "s3-backup workload rendered for external mode"

# Existing claim: no PVC resource, the deployment mounts the given claim.
render existing --set s3.backup.enabled=true --set s3.backup.existingClaim=my-backup
grep -q 'name: s3-backup-data$' "$tmp/existing.yaml" && fail "PVC rendered with existingClaim"
grep -q "claimName: 'my-backup'" "$tmp/existing.yaml" || fail "existing claim not mounted"

echo "s3 backup render checks passed"
