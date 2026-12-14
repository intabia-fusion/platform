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
import { parallel, positiveInt, tool } from './tenant-utils.mjs'

const count = positiveInt('N', 1000)
const limit = positiveInt('PAR', 10)
const prefix = process.env.PREFIX ?? 'co'
try {
  await parallel(Array.from({ length: count }, (_, i) => i + 1), limit, async (i) => {
    await tool('assign-workspace', `${prefix}${i}`, `${prefix}ws${i}`)
  })
  console.log(`Assigned ${count} memberships`)
} catch (error) {
  console.error(error)
  process.exitCode = 1
}
