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
import { strict as assert } from 'node:assert'
import { disrupt, measureRecovery, boundedConnect } from '../live'
import { ClientConnectEvent } from '@hcengineering/core'
import { summarizeRefresh } from '../scenarios/07-refresh-probe'

test('disruption failure propagates', async () => {
  await assert.rejects(disrupt(`${process.execPath} -e "process.exit(7)"`))
})

test('warm calls do not outlive deadline', async () => {
  const c = { close: async () => {} } as any
  const operation = measureRecovery([{ c }], async () => await new Promise(() => {}), '', 30)
  await assert.rejects(operation, /Initial warm failed or timed out/)
})

test('absence of callback without reconnect is not success', () => {
  assert.deepEqual(summarizeRefresh([[], [ClientConnectEvent.Reconnected], [ClientConnectEvent.Refresh]]),
    { reconnected: 1, refreshed: 1, upgraded: 0, unconfirmed: 1 })
})

test('a connection that finishes after timeout is closed', async () => {
  let finish: (client: any) => void = () => {}
  let closed = false
  const pending = new Promise<any>((resolve) => { finish = resolve })
  await assert.rejects(boundedConnect(pending, 10), /timed out/)
  finish({ close: async () => { closed = true } })
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(closed, true)
})

test('recovery bounds a hanging read after the initial warm', async () => {
  const c = { close: async () => {} } as any
  let calls = 0
  const operation = measureRecovery([{ c }], async () => {
    if (++calls > 1) await new Promise(() => {})
  }, '', 30)
  const result = await Promise.race([operation, new Promise<never>((_, reject) => setTimeout(() => reject(new Error('hung')), 200))])
  assert.equal(result.rec.length, 0)
})

test('reports each actual event when a connection emits multiple events', () => {
  assert.deepEqual(summarizeRefresh([[ClientConnectEvent.Upgraded, ClientConnectEvent.Reconnected]]),
    { reconnected: 1, refreshed: 0, upgraded: 1, unconfirmed: 0 })
})
