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
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { finished } from 'node:stream/promises'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { main } from './stand-snapshot.mjs'
import { main as toolMain } from '../tests/tool-pg.mjs'

test('Compose dump uses streams, unique names, and excludes failed dumps', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'snapshot-test-'))
  try {
    let fail = false
    const calls = []
    const runCommand = async (bin, args, options = {}) => {
      calls.push([bin, args])
      if (args.includes('ps') && args.includes('postgres')) return 'pg'
      if (args.includes('ps') && args.includes('minio')) return ''
      if (args.includes('pg_dump')) {
        options.output.end('dump')
        await finished(options.output)
        if (fail) throw new Error('dump failed')
      }
      return ''
    }
    const options = { args: ['dump', dir, 'bench'], env: { STAND_BACKEND: 'compose' }, runCommand }
    await main(options)
    await main(options)
    fail = true
    await assert.rejects(main(options), /dump failed/)
    const files = await readdir(dir)
    assert.equal(files.length, 2)
    assert.ok(files.every((file) => file.endsWith('.dump')))
    assert.equal(await readFile(join(dir, files[0]), 'utf8'), 'dump')
    assert.equal(calls.filter(([, args]) => args.includes('pg_dump')).length, 3)
    assert.ok(calls.every(([bin]) => bin === 'docker'))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Compose restore uses the matching archive and restarts MinIO after copy failure', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'snapshot-restore-'))
  try {
    const dump = join(dir, 'pg-sanity-one.dump')
    const archive = join(dir, 'minio-sanity-one.tar.gz')
    await writeFile(dump, 'postgres data')
    await writeFile(archive, gzipSync('matching archive'))
    await writeFile(join(dir, 'minio-other.tar.gz'), gzipSync('unrelated archive'))
    const calls = []
    let failCopy = false
    const runCommand = async (bin, args, options = {}) => {
      assert.equal(bin, 'docker')
      calls.push(args)
      if (args.includes('ps') && args.includes('postgres')) return 'pg'
      if (args.includes('ps') && args.includes('minio')) return 'minio'
      if (args.includes('pg_restore')) {
        assert.ok(args.includes('--single-transaction'))
        assert.ok(!args.includes('-j'))
        assert.equal(options.input.path, dump)
        let data = ''
        for await (const chunk of options.input) data += chunk
        assert.equal(data, 'postgres data')
      }
      if (args[0] === 'cp') {
        assert.equal(options.input.path, archive)
        assert.equal(options.inputTransforms.length, 1)
        for await (const chunk of options.input) assert.ok(chunk.length)
        if (failCopy) throw new Error('copy failed')
      }
      return args.includes('--services') ? 'postgres\nminio\ntransactor0\nnginx' : ''
    }
    const options = { args: ['restore', dump], env: { STAND_BACKEND: 'compose' }, runCommand }
    await main(options)
    assert.deepEqual(calls.filter((args) => ['stop', 'cp', 'start'].includes(args[0])), [
      ['stop', 'minio'], ['cp', '-', 'minio:/data'], ['start', 'minio']
    ])
    assert.ok(calls.some((args) => args.at(-1) === 'transactor0'))
    assert.ok(calls.some((args) => args.at(-1) === 'nginx'))
    calls.length = 0
    failCopy = true
    await assert.rejects(main(options), /copy failed/)
    assert.deepEqual(calls.filter((args) => ['stop', 'cp', 'start'].includes(args[0])), [
      ['stop', 'minio'], ['cp', '-', 'minio:/data'], ['start', 'minio']
    ])
    assert.ok(!calls.some((args) => args.includes('restart')))
    await rm(archive)
    calls.length = 0
    await main(options)
    assert.ok(!calls.some((args) => ['stop', 'cp', 'start'].includes(args[0])))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('remote and Kubernetes restores use a single transaction', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'snapshot-transaction-'))
  try {
    const dump = join(dir, 'pg-sanity.dump')
    await writeFile(dump, 'postgres data')
    await main({ args: ['restore', dump], env: { DB_URL: 'postgres://example' }, runCommand: async (bin, args) => {
      assert.equal(bin, 'pg_restore')
      assert.ok(args.includes('--single-transaction'))
      assert.ok(!args.includes('-j'))
    } })
    const script = await readFile(new URL('./stand-snapshot-k3s.sh', import.meta.url), 'utf8')
    assert.match(script, /pg_restore[^\n]*--single-transaction/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Kubernetes dump and restore stream through the configured backend', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'snapshot-k3s-'))
  try {
    const env = { STAND_BACKEND: 'k3s', STAND: 'ws-tests' }
    await main({ args: ['dump', dir, 'ws'], env, runCommand: async (bin, args, options) => {
      assert.equal(bin, 'bash')
      assert.deepEqual(args, ['./stand-snapshot-k3s.sh', 'dump'])
      options.output.end('postgres stream')
      await finished(options.output)
    } })
    const files = await readdir(dir)
    assert.equal(files.length, 1)
    const dump = join(dir, files[0])
    assert.equal(await readFile(dump, 'utf8'), 'postgres stream')
    await main({ args: ['restore', dump], env, runCommand: async (bin, args, options) => {
      assert.equal(bin, 'bash')
      assert.deepEqual(args, ['./stand-snapshot-k3s.sh', 'restore'])
      assert.equal(options.input.path, dump)
      let data = ''
      for await (const chunk of options.input) data += chunk
      assert.equal(data, 'postgres stream')
    } })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('explicit Kubernetes backend rejects DB_URL before connecting', async () => {
  await assert.rejects(main({ args: ['dump'], env: { STAND_BACKEND: 'k3s', DB_URL: 'postgres://wrong' } }), /DB_URL cannot be combined/)
})

test('Kubernetes tool streams index YAML without passing host paths to the pod', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'index yaml-'))
  try {
    const file = join(dir, 'indexes with spaces.yaml')
    const yaml = 'version: 1\ndomains: {}\n'
    await writeFile(file, yaml)
    let received = ''
    const spawnProcess = (bin, args, options) => {
      assert.equal(bin, 'bash')
      assert.equal(args[0], './tool-pg.sh')
      assert.equal(args[2], file)
      assert.equal(options.env.TOOL_FROM_NODE, '1')
      const child = new EventEmitter()
      if (args[1] === 'apply-indexes') {
        child.stdin = new PassThrough()
        child.stdin.on('data', (chunk) => { received += chunk })
        child.stdin.on('end', () => { child.emit('close', 0) })
      } else {
        child.stdout = new PassThrough()
        queueMicrotask(() => {
          child.stdout.end(yaml)
          child.emit('close', 0)
        })
      }
      return child
    }
    const env = { STAND_BACKEND: 'k3s' }
    await toolMain({ args: ['apply-indexes', file, '--apply'], env, spawnProcess })
    assert.equal(received, yaml)
    await rm(file)
    await toolMain({ args: ['dump-indexes', file], env, spawnProcess })
    assert.equal(await readFile(file, 'utf8'), yaml)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('unknown tool backend is rejected', () => {
  const script = new URL('../tests/tool-pg.mjs', import.meta.url)
  const result = spawnSync(process.execPath, [fileURLToPath(script), 'dump-indexes', 'unused'], {
    env: { ...process.env, STAND_BACKEND: 'wrong' }, encoding: 'utf8'
  })
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /unknown STAND_BACKEND/)
})
