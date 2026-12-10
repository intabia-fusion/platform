# HyperDX dashboards

Portable dashboard templates for the ClickStack in `deployment/kubernetes/charts/monitoring`.
They are not provisioned by Helm: HyperDX keeps dashboards in MongoDB, so import them once
through the UI.

| File | Shows |
| --- | --- |
| `platform-services.json` | Throughput, error rate, p95 and slowest operations per service |
| `platform-usage.json` | Active users/workspaces, find and tx counters, rejected requests, client traffic |
| `nodejs.json` | V8 heap, heap space, event loop delay and utilization per service |
| `logs.json` | Log volume, warn/error volume and top messages per service |
| `hosts.json` | Node CPU, memory and load average |

## Import

1. Open HyperDX (local stand: `kubectl -n monitoring port-forward svc/monitoring-app 3000:3000`,
   then <http://localhost:3000>).
2. **Dashboards -> Create Dashboard -> Import Dashboard**.
3. Choose one JSON file.
4. The import page maps tiles by source name. Keep the sources named `Traces`, `Logs` and
   `Metrics`; the mapping is filled automatically. Map manually if the names differ.
5. **Finish Import**.

To replace an existing dashboard, open
`http://<hyperdx>/dashboards/import?dashboardId=<id>` and import the file again.

## Platform metrics

`platform-usage.json` reads the counters the server exports from `sessionManager`:

- `sessions` with `Attributes['kind']` = `user`, `system`, `anonymous`, `total`, `hung`;
  `max` over the selected window is the active session count.
- `workspaces` with `Attributes['kind']` = `all`, `user`, `systemonly`.
- `find`, `tx`, `domainRequest` with `Attributes['domain']`: counters reset every 10 seconds,
  so the dashboard sums them per interval. The window totals are the number tiles.
- `request-rejected` with `Attributes['code']` and `Attributes['method']`.
- `addSession`, `startWorkspace`, `clientSendBytes`, `msg-send-delta`.

They are gauges on the wire (the metrics context exports one gauge per counter name), which is
why the tiles use `metricType: gauge` even for counters.

HyperDX's own `hdx-oss-api` tracing is disabled in `values-monitoring.yaml` with
`OTEL_SDK_DISABLED=true`; it would otherwise dominate every service view. The dashboard queries
also exclude it, which hides spans written before the flag was applied.

## Retention

Telemetry tables keep 14 days. The ClickHouse exporter creates them with 30 days, so
`templates/clickhouse-ttl.yaml` runs a post-install/post-upgrade hook that rewrites the TTL on
`otel_traces`, `otel_logs`, `otel_metrics_*` and `hyperdx_sessions`.
Override with `clickstack.clickhouse.ttlDays`.

## Logs

`logs.json` is useful only when services export OTLP logs. The platform does this when
`OTEL_LOGGER_ENABLED=true`; every `MeasureContext.info/warn/error` becomes a log record.
On a test stand:

```bash
STAND_MONITORING=1 STAND_MONITORING_LOGS=1 ./tests/dotest-k3d.sh
```

Log volume is much higher than span volume; watch ClickHouse memory and the suite's slow-action
tail. Without the flag the dashboard shows only ClickHouse/HyperDX internal logs.

## Test-stand lifecycle

`prepare-test-stand.sh` installs/upgrades the monitoring release and truncates the ClickHouse
telemetry tables on every `STAND_MONITORING=1` run. Dashboards and the HyperDX team live in the
MongoDB PVC, which is not truncated, so imported dashboards survive runs. Removing a stand
(`down.sh`) deletes only the stand namespace, never `monitoring`.
