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
import { spawn } from 'node:child_process'
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, readdir, rename, rm, stat } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { pipeline } from 'node:stream/promises'
import { createGunzip, createGzip } from 'node:zlib'

const dir = dirname(fileURLToPath(import.meta.url))
const root = resolve(dir, '..')
const compose = {
  sanity: ['-f', join(root, 'tests/docker-compose.yaml'), '-p', 'sanity'],
  'ws-tests': ['-f', join(root, 'ws-tests/docker-compose.yaml'), '-p', 'sanity'],
  dev: ['-f', join(root, 'dev/docker-compose.yaml')]
}

async function run (bin, args, { input, inputTransforms = [], output, transforms = [], capture = false, env = process.env } = {}) {
  const child = spawn(bin, args, { env, cwd: dir, stdio: [input ? 'pipe' : 'inherit', output || capture ? 'pipe' : 'inherit', 'inherit'] })
  let captured = ''
  if (capture) child.stdout.on('data', (chunk) => { captured += chunk.toString() })
  const done = new Promise((resolve, reject) => {
    child.on('error', reject)
    child.on('close', (code) => code === 0 ? resolve() : reject(new Error(`${bin} exited with ${code}`)))
  })
  const streams = []
  if (input) streams.push(pipeline(input, ...inputTransforms, child.stdin))
  if (output) streams.push(pipeline(child.stdout, ...transforms, output))
  await Promise.all([done, ...streams])
  return captured.trim()
}

async function newestDump (path, env) {
  if ((await stat(path).catch(() => null))?.isFile()) return path
  if (env.BENCH_DUMP) return resolve(env.BENCH_DUMP)
  const names = await readdir(path).catch(() => [])
  const files = await Promise.all(names.filter((name) => /^pg-.*\.dump$/.test(name)).map(async (name) => {
    const file = join(path, name)
    return { file, time: (await stat(file)).mtimeMs }
  }))
  files.sort((a, b) => b.time - a.time)
  if (!files.length) throw new Error(`no pg-*.dump found in ${path}`)
  return files[0].file
}

export async function main ({ args = process.argv.slice(2), env = process.env, runCommand = run } = {}) {
  const run = runCommand
  const [command, suppliedPath, label] = args
  const stand = env.STAND || 'sanity'
  const backend = env.STAND_BACKEND || 'compose'
  const target = resolve(suppliedPath || env.BENCH_BACKUPS || join(homedir(), 'Develop/private/bench-backups'))
  const port = stand === 'dev' ? '5432' : '5433'
  if (!['dump', 'restore'].includes(command)) throw new Error('usage: stand-snapshot.mjs dump|restore [dir|file] [label]')
  if (!compose[stand]) throw new Error(`unknown STAND: ${stand}`)
  if (!['compose', 'k3s'].includes(backend)) throw new Error(`unknown STAND_BACKEND: ${backend}`)
  if (backend === 'k3s' && env.DB_URL) throw new Error('DB_URL cannot be combined with STAND_BACKEND=k3s')
  if (env.DB_URL) {
    if (command === 'dump') {
      const partial = `${target}.${randomUUID()}.partial`
      try {
        await run('pg_dump', [env.DB_URL, '-Fc', '-Z3', '-f', partial])
        await rename(partial, target)
      } finally {
        await rm(partial, { force: true })
      }
    } else await run('pg_restore', ['-d', env.DB_URL, '--clean', '--if-exists', '--no-owner', '--exit-on-error', '--single-transaction', target])
    return
  }
  const stamp = `${label || stand}-${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12)}-${randomUUID()}`
  let pg
  let minio
  if (backend === 'compose') {
    pg = await run('docker', ['compose', ...compose[stand], 'ps', '-q', 'postgres'], { capture: true })
    if (!pg) throw new Error(`postgres container not found for ${stand}`)
    minio = await run('docker', ['compose', ...compose[stand], 'ps', '-q', 'minio'], { capture: true })
  }
  const k8s = ['./stand-snapshot-k3s.sh', command]
  const pgArgs = ['-p', port, '-U', 'postgres', '-d', 'postgres']
  if (command === 'dump') {
    await mkdir(target, { recursive: true })
    const dump = join(target, `pg-${stamp}.dump`)
    const partial = `${dump}.partial`
    try {
      if (backend === 'k3s') await run('bash', k8s, { output: createWriteStream(partial) })
      else await run('docker', ['exec', pg, 'pg_dump', ...pgArgs, '-Fc'], { output: createWriteStream(partial) })
      if (minio) await run('docker', ['cp', `${minio}:/data/.`, '-'], { output: createWriteStream(join(target, `minio-${stamp}.tar.gz`)), transforms: [createGzip()] })
      else console.error('Blob data excluded')
      await rename(partial, dump)
    } finally {
      await rm(partial, { force: true })
    }
    console.log(`PostgreSQL dump: ${dump}`)
    return
  }
  const dump = await newestDump(target, env)
  if (!(await stat(dump).catch(() => null))?.isFile()) throw new Error(`dump not found: ${dump}`)
  if (backend === 'k3s') {
    await run('bash', k8s, { input: createReadStream(dump) })
    console.log('Restart platform services to clear cached state. Blob data was not restored.')
    return
  }
  await run('docker', ['exec', '-i', pg, 'pg_restore', ...pgArgs, '--clean', '--if-exists', '--no-owner', '--exit-on-error', '--single-transaction'], { input: createReadStream(dump) })
  const name = basename(dump, '.dump').replace(/^pg-/, '')
  const archive = env.BENCH_MINIO || join(dirname(dump), `minio-${name}.tar.gz`)
  if (minio && (await stat(archive).catch(() => null))?.isFile()) {
    await run('docker', ['stop', minio])
    try {
      await run('docker', ['cp', '-', `${minio}:/data`], { input: createReadStream(archive), inputTransforms: [createGunzip()] })
    } finally {
      await run('docker', ['start', minio])
    }
  } else console.error('No matching blob archive restored')
  const services = (await run('docker', ['compose', ...compose[stand], 'ps', '--services'], { capture: true })).split(/\s+/).filter((service) => service && !/^(postgres|cockroach|minio|elastic|elastic-plugins|redpanda|redpanda_console|db-migrator|nginx)$/.test(service))
  if (services.length) await run('docker', ['compose', ...compose[stand], 'restart', ...services])
  await run('docker', ['compose', ...compose[stand], 'restart', 'nginx'])
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((err) => { console.error(err.message); process.exitCode = 1 })
}
