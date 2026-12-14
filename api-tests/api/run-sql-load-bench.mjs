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

import { spawn, execFileSync } from 'node:child_process'
import { createWriteStream, existsSync } from 'node:fs'
import { mkdir, mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const apiDir = dirname(fileURLToPath(import.meta.url))
const root = resolve(apiDir, '../..')
const testsDir = join(root, 'tests')
const require = createRequire(import.meta.url)

function standUrl (env) {
  const backend = env.STAND_BACKEND ?? 'compose'
  if (backend === 'compose') return 'http://localhost:8083'
  if (backend !== 'k3s') throw new Error(`unknown STAND_BACKEND: ${backend}`)
  const output = execFileSync('bash', ['-c', 'source deployment/kubernetes/scripts/lib.sh; stand_host sanity; published_https_port'], {
    cwd: root, encoding: 'utf8', env
  }).trim().split(/\r?\n/)
  if (output.length !== 2 || output.some((value) => value === '')) throw new Error('sanity stand host is not configured')
  if (!env.NODE_EXTRA_CA_CERTS) {
    try {
      const certificate = join(execFileSync('mkcert', ['-CAROOT'], { encoding: 'utf8' }).trim(), 'rootCA.pem')
      if (existsSync(certificate)) env.NODE_EXTRA_CA_CERTS = certificate
    } catch {}
  }
  return `https://${output[0]}:${output[1]}`
}

function execute (command, args, { cwd, env, log }) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, { cwd, env, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] })
    const output = log == null ? undefined : createWriteStream(log)
    output?.on('error', (err) => { child.kill(); reject(err) })
    child.stdout.on('data', (data) => { process.stdout.write(data); output?.write(data) })
    child.stderr.on('data', (data) => { process.stderr.write(data); output?.write(data) })
    child.on('error', reject)
    child.on('close', (code, signal) => {
      const finish = () => code === 0 ? resolvePromise() : reject(new Error(`${command} failed: ${signal ?? code}`))
      if (output != null) output.end(finish)
      else finish()
    })
  })
}

export async function runBenchmark ({ env = { ...process.env }, run = execute, url = standUrl } = {}) {
  const expected = url(env)
  if (env.BENCH_URL != null && env.BENCH_URL !== expected) throw new Error(`BENCH_URL must be ${expected}`)
  Object.assign(env, {
    STAND_BACKEND: env.STAND_BACKEND ?? 'compose', BENCH_URL: expected,
    SERVER_SECRET: env.SERVER_SECRET ?? 'secret', BENCH_SQL_LOAD: '1',
    BENCH_WORKSPACES: env.BENCH_WORKSPACES ?? 'sanity-ws', ACCOUNTS_URL: `${expected}/_account`,
    BENCH_STATS_DIR: resolve(env.BENCH_STATS_DIR ?? join(tmpdir(), 'bench-stats'))
  })
  await mkdir(env.BENCH_STATS_DIR, { recursive: true })
  const indexDir = await mkdtemp(join(testsDir, '.sql-load-indexes-'))
  const indexes = join(indexDir, 'indexes.yaml')
  let restore = false
  let interrupted
  const interrupt = (signal) => { interrupted ??= signal }
  const onInt = () => interrupt('SIGINT')
  const onTerm = () => interrupt('SIGTERM')
  process.on('SIGINT', onInt)
  process.on('SIGTERM', onTerm)
  const tool = async (args, log) => await run(process.execPath, [join(testsDir, 'tool-pg.mjs'), '--direct', ...args], { cwd: root, env, log })
  const bench = async (tag) => await run(process.execPath, [require.resolve('jest/bin/jest'), '--forceExit', '--testPathPattern', 'sql-load.benchmark'], {
    cwd: apiDir, env: { ...env, API_STAND: 'external', BENCH_LABEL: tag },
    log: join(env.BENCH_STATS_DIR, `bench-${tag}.log`)
  })
  try {
    await tool(['dump-indexes', indexes])
    if ((await stat(indexes)).size === 0) throw new Error(`index dump is empty: ${indexes}`)
    await tool(['apply-indexes', indexes])
    if (interrupted != null) throw new Error(`interrupted: ${interrupted}`)
    await bench('with-indexes')
    if (interrupted != null) throw new Error(`interrupted: ${interrupted}`)
    restore = true
    await tool(['drop-indexes', '--keep-unique', '--apply'], join(env.BENCH_STATS_DIR, 'drop-indexes.log'))
    if (interrupted != null) throw new Error(`interrupted: ${interrupted}`)
    await bench('without-indexes')
    if (interrupted != null) throw new Error(`interrupted: ${interrupted}`)
  } finally {
    try {
      if (restore) {
        try {
          await tool(['apply-indexes', indexes, '--apply'], join(env.BENCH_STATS_DIR, 'apply-indexes.log'))
        } catch (err) {
          throw new Error(`index restore failed; retained index dump: ${indexes}`, { cause: err })
        }
      }
      await rm(indexDir, { recursive: true, force: true })
    } finally {
      process.off('SIGINT', onInt)
      process.off('SIGTERM', onTerm)
    }
    if (interrupted != null) throw new Error(`interrupted: ${interrupted}`)
  }
}

if (process.argv[1] != null && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runBenchmark().catch((err) => { console.error(err); process.exitCode = 1 })
}
