#!/usr/bin/env node
//
// Copyright © 2026 Intabia Fusion.
//
// Licensed under the Eclipse Public License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may
// obtain a copy of the License at https://www.eclipse.org/legal/epl-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
//
// See the License for the specific language governing permissions and
// limitations under the License.
//

const fs = require('fs')
const os = require('os')

function cpuPercent (previous, current) {
  let total = 0
  let idle = 0
  for (let i = 0; i < current.length; i++) {
    for (const key of Object.keys(current[i].times)) {
      const delta = current[i].times[key] - previous[i].times[key]
      total += delta
      if (key === 'idle') idle += delta
    }
  }
  return total > 0 ? Math.max(0, Math.min(100, ((total - idle) / total) * 100)) : 0
}

if (require.main === module) {
  const outIndex = process.argv.indexOf('--out')
  const intervalIndex = process.argv.indexOf('--interval')
  const out = process.argv[outIndex + 1]
  const interval = intervalIndex < 0 ? 1000 : Number(process.argv[intervalIndex + 1])
  if (outIndex < 0 || !out || out.startsWith('--') || !Number.isSafeInteger(interval) || interval <= 0) {
    console.error('Usage: host-sampler.js --out <file> [--interval <positive integer milliseconds>]')
    process.exit(1)
  }
  let previous = os.cpus()
  process.on('SIGINT', () => process.exit(0))
  process.on('SIGTERM', () => process.exit(0))
  setInterval(() => {
    const current = os.cpus()
    const sample = {
      ts: Date.now(),
      cpu: cpuPercent(previous, current),
      mem: os.totalmem() - os.freemem(),
      load1: os.loadavg()[0]
    }
    previous = current
    fs.appendFileSync(out, JSON.stringify(sample) + '\n')
  }, interval)
}

module.exports = { cpuPercent }
