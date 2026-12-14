#!/usr/bin/env node
//
// Copyright © 2026 Intabia Fusion.
//
// Licensed under the Eclipse Public License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may
// obtain a copy of the License at https://www.eclipse.org/legal/epl-2.0
//
// How a stopped run is classified - the part of the telemetry that decides what a series counts as
// a defect. Run it after touching collect-run.js or stability.js:
//
//   node telemetry/selftest.js
//
const assert = require('node:assert')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { execFileSync } = require('node:child_process')

const HERE = __dirname

function spec (title, statuses) {
  return {
    title,
    tests: [
      {
        projectName: 'Platform',
        results: statuses.map((status, i) => ({
          status,
          duration: 100,
          retry: i,
          workerIndex: 0,
          startTime: new Date(1700000000000 + i * 1000).toISOString()
        }))
      }
    ]
  }
}

function collect (dir, specs, steps = []) {
  fs.mkdirSync(dir, { recursive: true })
  const report = { suites: [{ file: 'a.spec.ts', specs }] }
  fs.writeFileSync(path.join(dir, 'report.json'), JSON.stringify(report))
  fs.writeFileSync(path.join(dir, 'steps.ndjson'), steps.map((step) => JSON.stringify(step)).join('\n'))
  execFileSync(
    process.execPath,
    [path.join(HERE, 'collect-run.js'), '--dir', dir, '--report', path.join(dir, 'report.json'), '--steps', path.join(dir, 'steps.ndjson')],
    { stdio: 'pipe' }
  )
  return JSON.parse(fs.readFileSync(path.join(dir, 'run.json'), 'utf8'))
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'telemetry-selftest-'))
try {
  const accounting = collect(path.join(tmp, 'runs', 'accounting'), [spec('accounting', ['passed'])], [
    { file: 'a.spec.ts', depth: 0, category: 'test.step', ms: 1000 },
    { file: 'a.spec.ts', depth: 0, category: 'network', ms: 700 },
    { file: 'a.spec.ts', depth: 1, category: 'pw:api', ms: 400 }
  ])
  assert.strictEqual(accounting.totals.workSec, 1, 'network is not additional work')
  assert.strictEqual(accounting.files[0].seconds, 1, 'file time excludes network')

  const stopped = collect(path.join(tmp, 'runs', 'stopped'), [
    spec('finished before the stop', ['passed']),
    spec('still running at the stop', ['interrupted']),
    // A real failure that the stop caught on its retry is still a failure.
    spec('failed, then the stop caught the retry', ['failed', 'interrupted']),
    // `test.skip` is not a stop: a suite normally skips dozens, which would mark every run partial.
    spec('skipped by the suite', ['skipped'])
  ])
  assert.strictEqual(stopped.partial, true, 'a run with interrupted tests is partial')
  assert.strictEqual(stopped.totals.interrupted, 1, 'only the untouched test counts as interrupted')
  assert.deepStrictEqual(
    stopped.failed.map((t) => t.title),
    ['failed, then the stop caught the retry'],
    'a failure interrupted on retry must stay a failure'
  )

  const whole = collect(path.join(tmp, 'runs', 'whole'), [
    spec('green', ['passed']),
    spec('flaked once', ['failed', 'passed']),
    spec('skipped by the suite', ['skipped'])
  ])
  assert.strictEqual(whole.partial, false, 'skipped tests alone must not make a run partial')
  assert.strictEqual(whole.totals.interrupted, 0)
  assert.strictEqual(whole.totals.skipped, 1)
  assert.strictEqual(whole.totals.flaky, 1)
  assert.strictEqual(whole.failed.length, 0)

  const wholeDir = path.join(tmp, 'runs', 'whole')
  const render = () => {
    execFileSync(process.execPath, [path.join(HERE, 'render-report.js'), '--dir', wholeDir])
    return fs.readFileSync(path.join(wholeDir, 'report.html'), 'utf8')
  }
  const summary = () => execFileSync(process.execPath, [path.join(HERE, 'render-summary.js'), '--dir', wholeDir], { encoding: 'utf8' })
  assert.doesNotMatch(render(), /<h2>Host CPU<\/h2>/, 'old reports do not require host samples')
  assert.doesNotMatch(summary(), /Host load/, 'old summaries do not require host samples')
  whole.host = { samples: 2, cpuAvg: 30, cpuPeak: 40, memAvg: 2 * 1024 ** 3, memPeak: 3 * 1024 ** 3, load1Avg: 1.5, load1Peak: 2 }
  whole.docker = { totals: { cpuSeconds: 1, memPeak: 1024, rx: 0, tx: 0 }, containers: [{ name: 'test', cpuSeconds: 1, cpuAvg: 1, cpuPeak: 1, memAvg: 1024, memPeak: 1024, rx: 0, tx: 0 }] }
  fs.writeFileSync(path.join(wholeDir, 'run.json'), JSON.stringify(whole))
  fs.writeFileSync(path.join(wholeDir, 'docker.ndjson'), `${JSON.stringify({ ts: 1000, name: 'test', cpu: 1, mem: 1024, rx: 0, tx: 0 })}\n`)
  fs.writeFileSync(path.join(wholeDir, 'host.ndjson'), [
    JSON.stringify({ ts: 2000, cpu: 20, mem: 1024 ** 3, load1: 1 }),
    JSON.stringify({ ts: 11000, cpu: 40, mem: 3 * 1024 ** 3, load1: 2 })
  ].join('\n'))
  const html = render()
  assert.match(html, /Host CPU peak<\/span><b>40%<\/b>/)
  assert.match(html, /Host memory peak<\/span><b>3.00 GB<\/b>/)
  assert.match(html, /Host load peak<\/span><b>2<\/b>/)
  assert.match(html, /<h2>Host CPU<\/h2>/)
  assert.match(html, /<h2>Host memory<\/h2>/)
  assert.match(html, /<h2>Host load average, 1 minute<\/h2>/)
  assert.match(html, />10s<\/text>/, 'host and container charts share a time range')
  const hostSummary = summary()
  assert.match(hostSummary, /\| CPU, % of whole machine \| 30% \| 40% \| `[^`]+` \|/)
  assert.match(hostSummary, /\| RAM, including cache \| 2.0 GB \| 3.0 GB \| `[^`]+` \|/)
  assert.match(hostSummary, /\| Load average, 1 minute \| 1.5 \| 2 \| `[^`]+` \|/)
  fs.unlinkSync(path.join(wholeDir, 'docker.ndjson'))
  delete whole.docker
  fs.writeFileSync(path.join(wholeDir, 'run.json'), JSON.stringify(whole))
  assert.match(summary(), /\| Host load \| Average \| Peak \| Shape \|/, 'host summary does not require Docker')
  const hostOnly = render()
  assert.match(hostOnly, /No docker.ndjson/)
  for (const heading of ['Host CPU', 'Host memory', 'Host load average, 1 minute']) {
    assert.strictEqual(hostOnly.split(`<h2>${heading}</h2>`).length - 1, 1)
  }
  assert.strictEqual((hostOnly.match(/class="chart"/g) ?? []).length, 3)
  fs.unlinkSync(path.join(wholeDir, 'host.ndjson'))
  assert.match(summary(), /\| CPU, % of whole machine \| 30% \| 40% \|  \|/, 'host summary works without samples')

  const out = execFileSync(process.execPath, [path.join(HERE, 'stability.js'), 'stopped'], {
    cwd: tmp,
    encoding: 'utf8'
  })
  assert.match(out, /stopped, not counted below/, 'the row says the run was stopped')
  assert.match(out, /every run in this window was stopped/, 'and nothing is tallied from it')

  console.log('telemetry selftest: ok')
} finally {
  fs.rmSync(tmp, { recursive: true, force: true })
}
