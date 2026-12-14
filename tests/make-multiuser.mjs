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
import { writeFile, rename } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { parallel, positiveInt, tool } from './tenant-utils.mjs'

const count = positiveInt('U', 1000)
const limit = positiveInt('PAR', 10)
const prefix = process.env.PREFIX ?? 'co'
const path = resolve(fileURLToPath(new URL('.', import.meta.url)), process.env.MANIFEST ?? 'multiuser-manifest.json')
let seed = 12345
const random = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff }
const manifest = {}
const pairs = []
let user = 1
let workspace = 1
while (user <= count) {
  const roll = random()
  const size = Math.min(roll < 0.6 ? 1 + Math.floor(random() * 5) : roll < 0.9 ? 6 + Math.floor(random() * 15) : 21 + Math.floor(random() * 30), count - user + 1)
  const name = `${prefix}ws${workspace++}`
  manifest[name] = []
  for (let i = 0; i < size; i++) {
    const email = `${prefix}${user++}`
    manifest[name].push(email)
    pairs.push([email, name])
  }
}
try {
  await parallel(pairs, limit, async ([email, name]) => await tool('assign-workspace', email, name))
  const temporary = `${path}.${process.pid}.tmp`
  await writeFile(temporary, JSON.stringify(manifest))
  await rename(temporary, path)
  console.log(`Assigned ${pairs.length} memberships in ${Object.keys(manifest).length} workspaces to ${path}`)
} catch (error) {
  console.error(error)
  process.exitCode = 1
}
