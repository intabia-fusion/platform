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
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parallel, positiveInt, runTool, tool } from './tenant-utils.mjs'

const count = positiveInt('N', 50)
const createLimit = positiveInt('CREATE_PAR', 6)
const fillLimit = positiveInt('GEN_PAR', 2)
const small = positiveInt('SMALL', 1)
const medium = positiveInt('MED', 4)
const large = positiveInt('LARGE', 15)
const users = positiveInt('USERS', 15)
const meetings = positiveInt('MEETINGS', 150)
const channels = positiveInt('CHANNELS', 15)
const prefix = process.env.PREFIX ?? 'saas'
const log = process.env.LOG === undefined ? resolve(tmpdir(), 'generate-saas.log') : resolve(fileURLToPath(new URL('.', import.meta.url)), process.env.LOG)
const tenants = Array.from({ length: count }, (_, i) => i + 1)
try {
  if (process.env.SKIP_CREATE !== '1') {
    await parallel(tenants, createLimit, async (i) => {
      await tool('create-account', `${prefix}${i}`, '-f', 'Tenant', '-l', `U${i}`, '-p', '1234')
      await tool('create-workspace', `${prefix}ws${i}`, `email:${prefix}${i}`)
    })
  }
  if (process.env.NO_FILL !== '1') {
    await parallel(tenants, fillLimit, async (i) => {
      const scale = i % 20 === 0 ? large : i % 20 < 5 ? medium : small
      await runTool(['--direct', 'generate-big', `${prefix}ws${i}`, '--scale', String(scale), '--meetings', String(meetings), '--channels', String(channels), '--users', String(users), '--batch', '200'], log)
    })
  }
  console.log(`Prepared ${count} tenants`)
} catch (error) {
  console.error(error)
  process.exitCode = 1
}
