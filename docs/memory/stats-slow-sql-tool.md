# Stats SQL analysis tools (dev/tool)

Область: [Архитектура](../architecture.md)

Commands for finding slow PostgreSQL queries and missing indexes from the stats service: `stats-dump`, plus file-dump modes added to the pre-existing `dump-indexes`/`stats-analytics`.

## Where SQL lives in stats

Real SQL is in the metrics tree at `topResult[].params.sql` (raw) / `.psql` (formatted lines) / `.query` (original DocumentQuery). Populated by the postgres adapter's `findAll` (`foundations/server/packages/postgres/src/storage.ts`): the `ctx.with('findAll', ..., () => ({ query, psql, sql }), { metric: DB_QUERY_DURATION })` params callback, `DB_QUERY_DURATION = 'db.query.duration'`. Observed path in a real dump: `stats.measurements["session"].measurements["findAll"].measurements["client-find-all"].measurements.findAll.topResult[].params.sql`.

`/api/v1/analytics`'s `walk()` (`pods/stats/src/stats.ts`) only emits a node's `params` into `top` when that node has no child measurements (`!hasChildMeasurements && hasParams`); the postgres `findAll` node that carries the SQL params sits nested under `client-find-all` with further children, so its params never surface there in practice. Use `/api/v1/statistics?name=<service>` per-service to get the raw tree with SQL instead.

## Endpoints (pods/stats/src/stats.ts)

- `/api/v1/overview?token=` - all live services (data keys = service names), admin only
- `/api/v1/statistics?name=<service>&token=` - raw ServiceStatistics tree for one service (has SQL)
- `/api/v1/analytics?...` - aggregated top per leaf/param, `top.params` present but rarely populated for SQL nodes (see above)

All need admin token: `generateToken(systemAccountUuid, undefined, { admin: 'true' }, SERVER_SECRET)`.

## Commands

- `stats-dump --url <platform> -o <dir> [--filter transactor]` - overview + per-service raw JSON to dir
- `dump-indexes <file>` - dumps pg_indexes per domain to YAML (needs DB access).
- `stats-analytics --json <file>` - file-dump mode for the existing command.
