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
import { spawn, spawnSync } from 'node:child_process'
import { createReadStream, createWriteStream, existsSync } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const dir = dirname(fileURLToPath(import.meta.url))
const root = resolve(dir, '..')
export async function main ({ args = process.argv.slice(2), env: inputEnv = process.env, spawnProcess = spawn } = {}) {
  args = [...args]
  const direct = args[0] === '--direct'
  if (direct) args.shift()
  const backend = inputEnv.STAND_BACKEND || 'compose'
  if (backend !== 'compose' && backend !== 'k3s') throw new Error(`unknown STAND_BACKEND: ${backend}`)
  if (backend === 'k3s') {
    const index = ['dump-indexes', 'apply-indexes'].includes(args[0])
    if (index && !args[1]) throw new Error('index file required')
    const env = { ...inputEnv, STAND_BACKEND: 'k3s', TOOL_FROM_NODE: '1' }
    const child = spawnProcess('bash', ['./tool-pg.sh', ...args], {
      cwd: dir, env, stdio: [index && args[0] === 'apply-indexes' ? 'pipe' : 'inherit', index && args[0] === 'dump-indexes' ? 'pipe' : 'inherit', 'inherit']
    })
    const result = new Promise((resolve, reject) => {
      child.on('error', reject)
      child.on('close', (code) => code === 0 ? resolve() : reject(new Error(`tool-pg exited with ${code}`)))
    })
    const streams = []
    if (index && args[0] === 'apply-indexes') streams.push(pipeline(createReadStream(args[1]), child.stdin))
    if (index && args[0] === 'dump-indexes') streams.push(pipeline(child.stdout, createWriteStream(args[1])))
    await Promise.all([result, ...streams])
    return
  }
  const version = spawnSync(process.execPath, [join(root, 'common/scripts/show_version.js')], { encoding: 'utf8' })
  if (version.status !== 0) throw new Error('cannot determine MODEL_VERSION')
  const port = direct ? 5433 : 6433
  const db = `postgresql://postgres:postgres@localhost:${port}/postgres`
  const env = {
    ...inputEnv,
    MODEL_VERSION: version.stdout.trim(), STORAGE_CONFIG: 'datalake|http://localhost:8083/_datalake',
    ACCOUNTS_URL: 'http://localhost:8083/_account', PLATFORM_URL: 'http://localhost:8083',
    REGION_CONFIG_JSON: JSON.stringify({ regions: { '': { transactors: [{ external: 'ws://localhost:8083/_tr0', internal: 'ws://localhost:8083/_tr0' }], collaborators: [{ external: 'ws://localhost:8083/_cl0', internal: 'ws://localhost:8083/_cl0' }] } } }),
    ACCOUNT_DB_URL: db, DB_URL: db, SERVER_SECRET: 'secret', QUEUE_CONFIG: 'localhost:19093;-staging'
  }
  const localBundle = join(dir, 'bundle.js')
  const bundle = existsSync(localBundle) ? localBundle : join(root, 'dev/tool/bundle/bundle.js')
  const options = (inputEnv.TOOL_OPTIONS || '').trim().split(/\s+/).filter(Boolean)
  const child = spawnProcess(process.execPath, [...options, bundle, ...args], { env, stdio: 'inherit' })
  await new Promise((resolve, reject) => {
    child.on('error', reject)
    child.on('close', (code) => code === 0 ? resolve() : reject(new Error(`tool-pg exited with ${code}`)))
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((err) => { console.error(err.message); process.exitCode = 1 })
}
