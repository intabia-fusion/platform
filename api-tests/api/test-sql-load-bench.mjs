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

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative, resolve } from 'node:path'
import { runBenchmark } from './run-sql-load-bench.mjs'

for (const backend of ['compose', 'k3s']) {
  for (const failure of ['none', 'validate', 'drop', 'benchmark', 'restore', 'signal']) {
    test(`${backend}: ${failure}`, async () => {
      const output = await mkdtemp(join(tmpdir(), 'sql-bench-test-'))
      const calls = []
      const listeners = [process.listenerCount('SIGINT'), process.listenerCount('SIGTERM')]
      let indexes
      const run = async (_command, args, options) => {
        const command = args[1] === '--direct' ? args[2] : options.env.BENCH_LABEL
        calls.push(command)
        assert.equal(options.env.BENCH_STATS_DIR, resolve(output))
        if (command === 'dump-indexes') {
          indexes = args[3]
          await writeFile(indexes, 'version: 1\ndomains: {}\n')
        }
        if (failure === 'validate' && command === 'apply-indexes' && !args.includes('--apply')) throw new Error('validate failed')
        if (failure === 'drop' && command === 'drop-indexes') throw new Error('drop failed')
        if (failure === 'benchmark' && command === 'without-indexes') throw new Error('benchmark failed')
        if (failure === 'signal' && command === 'drop-indexes') process.emit('SIGTERM')
        if (failure === 'restore' && command === 'apply-indexes' && args.includes('--apply')) throw new Error('restore failed')
      }
      try {
        const job = runBenchmark({ env: { STAND_BACKEND: backend, BENCH_STATS_DIR: relative(process.cwd(), output) }, run, url: () => 'http://example.test' })
        if (failure === 'none') await job
        else await assert.rejects(job)
        assert.deepEqual([process.listenerCount('SIGINT'), process.listenerCount('SIGTERM')], listeners)
        const applied = calls.filter((entry) => entry === 'apply-indexes').length
        assert.equal(applied, ['none', 'drop', 'benchmark', 'restore', 'signal'].includes(failure) ? 2 : 1)
        assert.equal(calls.includes('drop-indexes'), failure !== 'validate')
        if (failure === 'restore') assert.deepEqual(await readdir(join(indexes, '..')), ['indexes.yaml'])
        else await assert.rejects(readdir(join(indexes, '..')), { code: 'ENOENT' })
      } finally {
        if (indexes != null) await rm(join(indexes, '..'), { recursive: true, force: true })
        await rm(output, { recursive: true, force: true })
      }
    })
  }
}

test('rejects a benchmark URL for another stand before running commands', async () => {
  let called = false
  await assert.rejects(runBenchmark({
    env: { BENCH_URL: 'http://other' }, url: () => 'http://expected', run: async () => { called = true }
  }), /BENCH_URL must be/)
  assert.equal(called, false)
})
