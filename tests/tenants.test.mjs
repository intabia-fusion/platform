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
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, copyFile, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { parallel } from './tenant-utils.mjs'

const exec = promisify(execFile)
test('parallel limits work and reports failure', async () => {
  let active = 0
  let max = 0
  await parallel([1, 2, 3, 4], 2, async () => {
    max = Math.max(max, ++active)
    await new Promise((resolve) => setTimeout(resolve, 5))
    active--
  })
  assert.equal(max, 2)
  await assert.rejects(parallel([1], 1, async () => { throw new Error('failed') }), /failed/)
})

test('tenant tools propagate failures and write manifest only after assignment', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'tenants-'))
  t.after(async () => await rm(dir, { recursive: true, force: true }))
  for (const file of ['tenant-utils.mjs', 'make-multiuser.mjs', 'assign-tenants.mjs', 'generate-saas.mjs']) {
    await copyFile(new URL(file, import.meta.url), join(dir, file))
  }
  await writeFile(join(dir, 'tool-pg.mjs'), "if (process.env.FAIL_TOOL === '1') process.exit(1)\n")
  const env = { ...process.env, U: '8', N: '2', PAR: '2', CREATE_PAR: '2', NO_FILL: '1' }
  await assert.rejects(exec(process.execPath, [join(dir, 'make-multiuser.mjs')], { cwd: dir, env: { ...env, FAIL_TOOL: '1' } }))
  await assert.rejects(readFile(join(dir, 'multiuser-manifest.json')))
  await exec(process.execPath, [join(dir, 'make-multiuser.mjs')], { cwd: dir, env })
  const manifest = JSON.parse(await readFile(join(dir, 'multiuser-manifest.json'), 'utf8'))
  assert.equal(Object.values(manifest).flat().length, 8)
  await assert.rejects(exec(process.execPath, [join(dir, 'assign-tenants.mjs')], { cwd: dir, env: { ...env, FAIL_TOOL: '1' } }))
  await assert.rejects(exec(process.execPath, [join(dir, 'generate-saas.mjs')], { cwd: dir, env: { ...env, FAIL_TOOL: '1' } }))
  await exec(process.execPath, [join(dir, 'generate-saas.mjs')], { cwd: dir, env })
})
