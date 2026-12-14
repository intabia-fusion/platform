#!/usr/bin/env node
//
// Copyright © 2026 Intabia Fusion.
//
// Licensed under the Eclipse Public License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may
// obtain a copy of the License at https://www.eclipse.org/legal/epl-2.0
//

// run.json -> markdown for $GITHUB_STEP_SUMMARY, so a run reads from the job page itself.
//
//   node telemetry/render-summary.js --dir runs/ci [--title "UI tests: pg"]
//
// Sparklines, not images: a step summary renders markdown, and GitHub strips inline SVG.

const fs = require('fs')
const path = require('path')

const TOP = 10
const SPARK = '▁▂▃▄▅▆▇█'

function arg (name, fallback) {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : fallback
}

const sec = (v) => (v == null ? 'n/a' : v >= 60 ? `${Math.floor(v / 60)}m ${Math.round(v % 60)}s` : `${Math.round(v)}s`)
const bytes = (v) => {
  if (v == null) return 'n/a'
  const u = ['B', 'KiB', 'MiB', 'GiB', 'TiB']
  let i = 0
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024
    i++
  }
  return `${v.toFixed(i === 0 ? 0 : 1)} ${u[i]}`
}
const num = (v) => (v == null ? 'n/a' : v.toLocaleString('en-US').replace(/,/g, ' '))

function sparkline (values, buckets = 40) {
  if (values.length === 0) return ''
  const step = Math.max(1, Math.ceil(values.length / buckets))
  const folded = []
  for (let i = 0; i < values.length; i += step) {
    const slice = values.slice(i, i + step)
    folded.push(slice.reduce((a, b) => a + b, 0) / slice.length)
  }
  const max = Math.max(...folded)
  if (max === 0) return ''
  return folded.map((v) => SPARK[Math.min(SPARK.length - 1, Math.round((v / max) * (SPARK.length - 1)))]).join('')
}

// Per-tick totals across all containers, for the load sparklines.
function dockerTotals (dockerPath) {
  if (!fs.existsSync(dockerPath)) return undefined
  const cpu = new Map()
  const mem = new Map()
  for (const line of fs.readFileSync(dockerPath, 'utf8').split('\n')) {
    if (line.trim() === '') continue
    let r
    try {
      r = JSON.parse(line)
    } catch {
      continue
    }
    cpu.set(r.ts, (cpu.get(r.ts) ?? 0) + (r.cpu ?? 0))
    mem.set(r.ts, (mem.get(r.ts) ?? 0) + (r.mem ?? 0))
  }
  const stamps = [...cpu.keys()].sort((a, b) => a - b)
  if (stamps.length === 0) return undefined
  return { cpu: stamps.map((s) => cpu.get(s)), mem: stamps.map((s) => mem.get(s) / 1073741824) }
}

function hostSamples (hostPath) {
  if (!fs.existsSync(hostPath)) return []
  const samples = []
  for (const line of fs.readFileSync(hostPath, 'utf8').split('\n')) {
    if (line.trim() === '') continue
    try {
      const sample = JSON.parse(line)
      if (['ts', 'cpu', 'mem', 'load1'].every((key) => Number.isFinite(sample[key]))) samples.push(sample)
    } catch {}
  }
  return samples.sort((a, b) => a.ts - b.ts)
}

function table (header, rows) {
  if (rows.length === 0) return []
  return [
    `| ${header.join(' | ')} |`,
    `| ${header.map(() => '---').join(' | ')} |`,
    ...rows.map((r) => `| ${r.join(' | ')} |`),
    ''
  ]
}

function details (title, body) {
  if (body.length === 0) return []
  return ['<details><summary>' + title + '</summary>', '', ...body, '</details>', '']
}

function main () {
  const dir = arg('dir', '.')
  const runPath = path.join(dir, 'run.json')
  if (!fs.existsSync(runPath)) {
    console.error(`[telemetry] ${runPath} not found`)
    process.exit(1)
  }
  const run = JSON.parse(fs.readFileSync(runPath, 'utf8'))
  const t = run.totals ?? {}
  const fp = run.fingerprint ?? {}
  const d = run.docker?.totals
  const isServer = (e) => e.path !== 'client' && !String(e.path ?? '').startsWith('client/')
  const monitor = (c) => /clickstack|openobserve|hyperdx|clickhouse|otel|monitoring/i.test(c.name)
  const out = []

  const title = arg('title', 'Run telemetry')
  out.push(`### ${title}`, '')
  out.push(
    `\`${(fp.sha ?? '?').slice(0, 7)}\` · ${fp.env ?? '?'} · ${fp.cpuCount ?? '?'} cpu · ${fp.workers ?? '?'} workers`,
    ''
  )

  out.push(
    ...table(
      ['Wall', 'Work', 'Retries', 'Passed', 'Flaky', 'Failed', 'Skipped'],
      [
        [
          sec(t.wallSec),
          sec(t.workSec),
          sec(t.retrySec),
          t.expected ?? 0,
          t.flaky ?? 0,
          t.unexpected ?? 0,
          t.skipped ?? 0
        ]
      ]
    )
  )

  if (d !== undefined) {
    const load = dockerTotals(path.join(dir, 'docker.ndjson'))
    out.push(
      ...table(
        ['CPU', 'Peak memory', 'Network', 'Disk'],
        [
          [
            sec(d.cpuSeconds),
            d.memPeakConcurrent === undefined ? `${bytes(d.memPeak)} (sum of container peaks)` : `${bytes(d.memPeakConcurrent)} (concurrent)`,
            bytes((d.rx ?? 0) + (d.tx ?? 0)),
            `${bytes(d.diskRead ?? 0)} read / ${bytes(d.diskWrite ?? 0)} write`
          ]
        ]
      )
    )
    if (load !== undefined) {
      out.push(
        ...table(
          ['Over the run', 'Shape', 'Peak'],
          [
            ['CPU, % of a core', `\`${sparkline(load.cpu)}\``, `${Math.round(Math.max(...load.cpu))}%`],
            ['Memory', `\`${sparkline(load.mem)}\``, `${Math.max(...load.mem).toFixed(1)} GiB`]
          ]
        )
      )
    }
  }

  if (run.host !== undefined) {
    const h = run.host
    const samples = hostSamples(path.join(dir, 'host.ndjson'))
    const shape = (key) => samples.length > 0 ? `\`${sparkline(samples.map((s) => s[key]))}\`` : ''
    out.push(
      ...table(
        ['Host load', 'Average', 'Peak', 'Shape'],
        [
          ['CPU, % of whole machine', `${num(h.cpuAvg)}%`, `${num(h.cpuPeak)}%`, shape('cpu')],
          ['RAM, including cache', bytes(h.memAvg), bytes(h.memPeak), shape('mem')],
          ['Load average, 1 minute', num(h.load1Avg), num(h.load1Peak), shape('load1')]
        ]
      )
    )
  }

  const failed = run.failed ?? []
  if (failed.length > 0) {
    out.push(
      ...table(
        ['Failed', 'Attempts'],
        failed.slice(0, TOP).map((f) => [`${f.file} · ${f.title}`, f.attempts])
      )
    )
  }

  const flaky = run.flaky ?? []
  out.push(
    ...details(
      `Flaky (${flaky.length})`,
      table(
        ['Test', 'Attempts', 'Time'],
        flaky.slice(0, TOP).map((f) => [`${f.file} · ${f.title}`, f.attempts, sec(f.seconds)])
      )
    )
  )

  out.push(
    ...details(
      'Slowest test files',
      table(
        ['File', 'Time'],
        (run.files ?? []).slice(0, TOP).map((f) => [f.file, sec(f.seconds)])
      )
    )
  )

  out.push(
    ...details(
      `Container load (${(run.docker?.containers ?? []).length} pods)`,
      table(
        ['Container', 'CPU', 'Peak memory', 'Net rx/tx', 'Disk read/write'],
        (run.docker?.containers ?? []).filter((c) => !monitor(c)).slice(0, TOP).map((c) => [
          c.name,
          sec(c.cpuSeconds),
          bytes(c.memPeak),
          `${bytes(c.rx)} / ${bytes(c.tx)}`,
          `${bytes(c.diskRead)} / ${bytes(c.diskWrite)}`
        ])
      )
    )
  )

  const monitors = (run.docker?.containers ?? []).filter(monitor)
  if (monitors.length > 0) {
    out.push(...details('Monitoring containers', table(
      ['Container', 'CPU', 'Peak memory', 'Net rx/tx', 'Disk read/write'],
      monitors.map((c) => [c.name, sec(c.cpuSeconds), bytes(c.memPeak), `${bytes(c.rx)} / ${bytes(c.tx)}`, `${bytes(c.diskRead)} / ${bytes(c.diskWrite)}`])
    )))
  }

  const stats = run.stats
  if (stats !== undefined) {
    const server = stats.serverTotals
    const rows = (items) => (items ?? []).filter(isServer).slice(0, TOP).map((e) => [e.service, e.path, num(e.operations), `${num(e.avg)} ms`, sec(e.total / 1000)])
    out.push('Analytics: up to 1000 entries sorted by total, at least 10 calls per entry. This is a slice, not all traffic; nested measurements may overlap.', '')
    out.push(...table(['Sampled server operations', 'Operations/s', 'Summed time'], [[
      num(server?.operations), t.wallSec > 0 && server ? num(Math.round(server.operations / t.wallSec * 10) / 10) : 'n/a',
      server ? sec(server.timeMs / 1000) : 'n/a'
    ]]))
    out.push(
      ...details(
        'Sampled server operations',
        [
          ...table(
            ['Service', 'Operations', 'Time'],
            (stats.version === 2 ? stats.services ?? [] : []).slice(0, TOP).map((s) => [s.service, num(s.operations), sec(s.timeMs / 1000)])
          ),
          'Most called:', '', ...table(['Service', 'Path', 'Calls', 'Average', 'Total'], rows(stats.topByOps)),
          'Longest average:', '', ...table(['Service', 'Path', 'Calls', 'Average', 'Total'], rows(stats.topByAvg ?? [...(stats.top ?? [])].sort((a, b) => (b.avg ?? 0) - (a.avg ?? 0)))),
          'Largest total:', '', ...table(['Service', 'Path', 'Calls', 'Average', 'Total'], rows(stats.top))
        ]
      )
    )
    out.push(
      ...details(
        'Client metrics',
        table(
          ['Metric', 'Reports', 'Total'],
          (stats.client ?? []).slice(0, TOP).map((c) => [c.metric, num(c.operations), num(Math.round(c.total))])
        )
      )
    )
  }
  else out.push('Service statistics: unavailable.', '')

  console.log(out.join('\n'))
}

main()
