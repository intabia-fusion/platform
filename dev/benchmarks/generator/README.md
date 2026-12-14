# Data generator (load provisioning)

Tools to build and move prod-shaped dataset for load/stress testing.

## dev/stand-snapshot.mjs

Single dump/restore for any stand: Postgres + MinIO (blobs live there, not in
the SQL dump). Restore drops+recreates objects, then restarts platform services
so they drop cached workspace/model state (nginx last, it caches upstream IPs).

```
node dev/stand-snapshot.mjs dump    ~/Develop/private/bench-backups big-db   # STAND=sanity (default)
STAND=dev node dev/stand-snapshot.mjs restore ~/Develop/private/bench-backups
DB_URL=postgres://user:pass@host:5432/db node dev/stand-snapshot.mjs dump big.dump   # remote, DB only
STAND_BACKEND=k3s STAND=sanity node dev/stand-snapshot.mjs dump ~/Develop/private/bench-backups
STAND_BACKEND=k3s STAND=sanity node dev/stand-snapshot.mjs restore /path/to/pg-sanity.dump
```

Kubernetes uses the existing stand configuration and CloudNativePG primary. It dumps only the
stand's account database, without blobs or the separate ws region databases. Restore selects the
newest dump in a directory and leaves service restarts to the operator. Restore replaces database objects.
Compose snapshots include MinIO when available; only the archive matching the dump is selected.
Local sanity and ws-tests use the same Compose project and intentionally overwrite each other's data.
PostgreSQL restore runs in a single transaction; MinIO restore is a separate operation.

Restore snapshots explicitly with `node dev/stand-snapshot.mjs restore <file>`.

## generate-big / generate-data (dev/tool)

Data generator runs through full server pipeline (triggers,
activity, notifications, indexing), so lives in `dev/tool` (`gendata.ts`), not
here - needs server build, not light api-client this package uses.

- `generate-big <workspace>` - realistic mixed dataset (issues across projects,
  channels/threads, meetings, comments). Idempotent top-up: re-run to grow.
- `generate-data` - bulk tracker Issues only (fast fill path).

Run via tool wrapper so env (DB_URL, ACCOUNTS_URL, storage) set:
```
cd ws-tests && ./tool-europe.sh generate-big <ws-uuid> --projects 50 --tasks 100000
cd tests && node tool-pg.mjs --direct generate-big <workspace>
```

The direct wrapper uses a PostgreSQL session on Compose and the existing stand-tool connection on
Kubernetes. `tests/tool-pg.mjs` honors `STAND_BACKEND`; when unset, it uses Compose.

Full flag list and SQL-analysis commands: `dev/tool/BENCH.md`.

## Tenant provisioning

From the repository root, run `node tests/generate-saas.mjs`,
`node tests/assign-tenants.mjs` or `node tests/make-multiuser.mjs`.
The last command writes `tests/multiuser-manifest.json` by default.
Set `SKIP_CREATE=1` only when the tenant workspaces already exist.

PowerShell uses environment variables as follows:

```powershell
$env:PREFIX = 'co'
$env:N = '50'
$env:U = $env:N
$env:NO_FILL = '1'
node tests/generate-saas.mjs
node tests/make-multiuser.mjs
node api-tests/api/run-sql-load-bench.mjs
```

Restoring a snapshot replaces existing database objects and data. Run it separately only when
the target database is ready to be replaced.

```powershell
$env:BENCH_DUMP = 'C:\backups\pg-sanity.dump'
node dev/stand-snapshot.mjs restore $env:BENCH_DUMP
```
