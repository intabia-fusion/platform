#!/usr/bin/env bash
# Kubernetes PostgreSQL stream used by stand-snapshot.mjs.
set -euo pipefail
[ "${STAND_BACKEND:-}" = k3s ] || { echo "STAND_BACKEND=k3s required" >&2; exit 1; }
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/../deployment/kubernetes/scripts/lib.sh"
case "${STAND:-sanity}" in
  sanity|dev) K8S_STAND="${STAND:-sanity}" ;;
  ws-tests) K8S_STAND=ws ;;
  *) echo "unknown STAND: $STAND" >&2; exit 1 ;;
esac
PG_POD="$(postgres_primary_pod)"
PG_DB="$(stand_data "$K8S_STAND")"
[ -n "$PG_DB" ] || { echo "stand database not configured" >&2; exit 1; }
case "${1:-}" in
  dump) kc -n "$BASE_NAMESPACE" exec "$PG_POD" -- pg_dump -U postgres -d "$PG_DB" -Fc ;;
  restore) kc -n "$BASE_NAMESPACE" exec -i "$PG_POD" -- pg_restore -U postgres -d "$PG_DB" --clean --if-exists --no-owner --exit-on-error --single-transaction ;;
  *) echo "unknown command: ${1:-}" >&2; exit 1 ;;
esac
