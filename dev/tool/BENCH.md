# Load / bench tooling (dev/tool)

Entry points to provision prod-like dataset on **any** platform instance, plus SQL analysis.

## Generate data

- `generate-big <workspace>` — realistic mixed dataset through full server pipeline (triggers, activity, notifications). Flags:
  - `--projects N` — spread issues across N tracker projects (long-tailed)
  - `--tasks N` — total issues (split across projects)
  - `--status-dist "done=60,cancelled=15,inprogress=15,todo=7,backlog=3"` — status mix
  - `--channels N --threads <pct>` — channels + threaded messages
  - `--meetings N`, `--comments N`, `--updates N`, `--users N`, `--batch N`
  - `--scale <pct>` — scale all volumes off 1% defaults
  - `--json <file>` — write result
  Idempotent top-up per project/channel: re-run to resume / grow.
- `generate-data` — bulk tracker Issues only (fast path, batch sweep for fill-rate).

Run via tool wrapper so env (DB_URL, ACCOUNTS_URL, storage) set:
`cd ws-tests && ./tool-europe.sh generate-big <ws-uuid> --projects 50 --tasks 100000 ...`

## Fast dump / restore (large volume, any instance)

`dev/stand-snapshot.mjs` — Postgres + MinIO snapshot of a stand (`STAND=dev|sanity`), or DB-only against a remote `DB_URL`:
```
node dev/stand-snapshot.mjs dump    ~/Develop/private/bench-backups big-db
node dev/stand-snapshot.mjs restore ~/Develop/private/bench-backups
DB_URL=postgres://user:pass@host:5432/db node dev/stand-snapshot.mjs dump big.dump
```
Restore drops+recreates objects then loads, and restarts platform services so they drop cached workspace/model state. In `DB_URL` mode blobs are not included (they live in object storage).

Restore snapshots explicitly with `node dev/stand-snapshot.mjs restore <file>`.

## SQL analysis

- `dump-indexes <file>` / `apply-indexes <file>` / `drop-indexes` — inspect / sync DB index set against prod `indexes.yaml`.