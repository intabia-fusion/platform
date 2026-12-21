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

import core, { AccountRole, TxProcessor } from '@hcengineering/core'
import setting from '@hcengineering/setting'
import type { ApiKeyCheck } from '@hcengineering/account-client'
import { MissQueue, MISS_TIMEOUT_MS } from '../misses'

const workspace = '11111111-1111-4111-8111-111111111111' as any
const check: ApiKeyCheck = { workspace, keyId: 'key-1' } as any
const target: any = { transactorUrl: 'http://transactor.test', token: 'system-token' }
const context: any = { warn: jest.fn() }
const owners = [
  { person: 'owner-a', role: AccountRole.Owner },
  { person: 'owner-b', role: AccountRole.Owner },
  { person: 'member', role: AccountRole.User }
]
const originalFetch = global.fetch

async function waitFor (condition: () => boolean): Promise<void> {
  const deadline = Date.now() + 2000
  while (!condition()) {
    if (Date.now() > deadline) throw new Error('diagnostic queue did not settle')
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
}

afterEach(() => {
  global.fetch = originalFetch
  jest.clearAllMocks()
})

test('stores only five unmasked entries in the owner space using derived transactions', async () => {
  const transactions: any[] = []
  const history: any = { entries: [] }
  let space: any
  let historyCreated = false
  const findMethods: string[] = []
  let memberList = owners
  global.fetch = jest.fn(async (url, init) => {
    const request =
      init?.body == null ? { _class: new URL(String(url)).searchParams.get('class') } : JSON.parse(String(init.body))
    if (String(url) === 'http://accounts.test') {
      return new Response(JSON.stringify({ result: memberList }), { status: 200 })
    }
    if (String(url).includes('/find-all/')) {
      findMethods.push(init?.method ?? 'GET')
      const docs =
        request._class === core.class.Space ? (space === undefined ? [] : [space]) : historyCreated ? [history] : []
      return new Response(JSON.stringify(docs))
    }
    transactions.push(request)
    if (request.scope === 'webhook-misses-space' && space === undefined) {
      space = { _class: request.txes[0].objectClass, ...request.txes[0].attributes }
    }
    if (request.scope === 'webhook-misses:key-1') historyCreated = true
    if (request.objectClass === setting.class.WebhookMissSpace && request.operations !== undefined) {
      Object.assign(space, request.operations)
    }
    if (request.objectClass === setting.class.WebhookMissHistory && request.operations !== undefined) {
      TxProcessor.applyUpdate(history, request.operations)
    }
    return new Response('{}', { status: 200 })
  }) as any
  const queue = new MissQueue(context, 'http://accounts.test')
  for (let i = 0; i < 7; i++) {
    queue.enqueue(target, check, { number: i, password: 'secret', token: 'x', text: 'Bearer value' }, [])
  }
  await waitFor(() => transactions.filter((tx) => tx.objectClass === setting.class.WebhookMissHistory).length === 7)
  expect(history.entries.map((entry: any) => JSON.parse(entry.body).number)).toEqual([6, 5, 4, 3, 2])
  expect(JSON.parse(history.entries[0].body)).toEqual({
    number: 6,
    password: 'secret',
    token: 'x',
    text: 'Bearer value'
  })
  for (const tx of transactions) {
    expect(tx.space).toBe(core.space.DerivedTx)
    for (const child of tx.txes ?? []) expect(child.space).toBe(core.space.DerivedTx)
  }
  const spaceUpdates = transactions.filter((tx) => tx.objectClass === setting.class.WebhookMissSpace)
  expect(spaceUpdates).toEqual([])
  expect(findMethods.length).toBeGreaterThan(0)
  expect(findMethods.every((method) => method === 'GET')).toBe(true)
  expect(space.members).toEqual(['owner-a', 'owner-b'])
  memberList = [{ person: 'owner-b', role: AccountRole.Owner }]
  queue.enqueue(target, check, { number: 7 }, [])
  await waitFor(() => transactions.filter((tx) => tx.objectClass === setting.class.WebhookMissHistory).length === 8)
  const updatedSpace = transactions.filter((tx) => tx.objectClass === setting.class.WebhookMissSpace)[0]
  expect(updatedSpace.objectId).toBe(setting.space.WebhookMissHistory)
  expect(updatedSpace.operations).toEqual({ members: ['owner-b'], owners: ['owner-b'], private: true, archived: false })
  memberList = []
  queue.enqueue(target, check, { number: 8 }, [])
  await waitFor(() => transactions.filter((tx) => tx.objectClass === setting.class.WebhookMissHistory).length === 9)
  expect(
    transactions.filter((tx) => tx.objectClass === setting.class.WebhookMissSpace).slice(-1)[0].operations.members
  ).toEqual([])

  delete space.archived
  queue.enqueue(target, check, { number: 9 }, [])
  await waitFor(() => transactions.filter((tx) => tx.objectClass === setting.class.WebhookMissHistory).length === 10)
  expect(space.archived).toBe(false)
  expect(
    transactions.filter((tx) => tx.objectClass === setting.class.WebhookMissSpace).slice(-1)[0].operations.archived
  ).toBe(false)

  queue.enqueue(target, check, { long: 'x'.repeat(10000) }, [])
  await waitFor(() => transactions.filter((tx) => tx.objectClass === setting.class.WebhookMissHistory).length === 11)
  expect(history.entries[0].body).toHaveLength(8193)

  const deep: any = {}
  let node = deep
  for (let i = 0; i < 12000; i++) {
    node.child = {}
    node = node.child
  }
  expect(() => {
    queue.enqueue(target, check, deep, [])
  }).not.toThrow()
  await waitFor(() => transactions.filter((tx) => tx.objectClass === setting.class.WebhookMissHistory).length === 12)
  expect(history.entries[0].body).toBe('"[body unavailable]"')
  queue.close()
})

test('drops a rate-limited write without retries and does not send anything to the transactor', async () => {
  global.fetch = jest.fn(async () => new Response(null, { status: 429 })) as any
  const queue = new MissQueue(context, 'http://accounts.test')
  queue.enqueue(target, check, { hello: 'world' }, [])
  await waitFor(() => context.warn.mock.calls.length === 1)
  expect(global.fetch).toHaveBeenCalledTimes(1)
  queue.close()
})

test.each(['find-all', 'tx'] as const)('transactor %s 429 is not retried and releases the queue', async (failAt) => {
  const methods: string[] = []
  global.fetch = jest.fn(async (url, init) => {
    if (String(url) === 'http://accounts.test') return new Response(JSON.stringify({ result: owners }))
    const operation = String(url).includes('/find-all/') ? 'find-all' : 'tx'
    methods.push(operation)
    if (operation === failAt) return new Response('', { status: 429, headers: { 'Retry-After-ms': '60000' } })
    return new Response('[]')
  }) as any
  const queue = new MissQueue(context, 'http://accounts.test')
  queue.enqueue(target, check, { hello: 'world' }, [])
  await waitFor(() => context.warn.mock.calls.length === 1)
  expect(methods).toEqual(failAt === 'find-all' ? ['find-all'] : ['find-all', 'tx'])
  expect((queue as any).active.size).toBe(0)
  queue.close()
})

test('deadline aborts an in-flight transactor request after the account lookup', async () => {
  jest.useFakeTimers()
  try {
    let aborted = false
    global.fetch = jest.fn(async (url, init) => {
      if (String(url) === 'http://accounts.test') return new Response(JSON.stringify({ result: owners }))
      return await new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          aborted = true
          reject(new Error('aborted'))
        })
      })
    }) as any
    const queue = new MissQueue(context, 'http://accounts.test')
    queue.enqueue(target, check, { hello: 'world' }, [])
    await jest.advanceTimersByTimeAsync(MISS_TIMEOUT_MS)
    expect(aborted).toBe(true)
    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect((queue as any).active.size).toBe(0)
    queue.close()
  } finally {
    jest.useRealTimers()
  }
})

test('bounded queue aborts the in-flight request on close and discards queued work', async () => {
  let aborted = false
  global.fetch = jest.fn(
    (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          aborted = true
          reject(new Error('aborted'))
        })
      })
  ) as any
  const queue = new MissQueue(context, 'http://accounts.test')
  for (let i = 0; i < 110; i++) queue.enqueue(target, check, { i }, [])
  expect(global.fetch).toHaveBeenCalledTimes(1)
  expect((queue as any).pending).toHaveLength(99)
  queue.close()
  await waitFor(() => aborted)
  await new Promise((resolve) => setTimeout(resolve, 10))
  expect(global.fetch).toHaveBeenCalledTimes(1)
})

test('deadline aborts a hung request and frees the queue slot', async () => {
  jest.useFakeTimers()
  try {
    let aborted = false
    global.fetch = jest.fn(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            aborted = true
            reject(new Error('aborted'))
          })
        })
    ) as any
    const queue = new MissQueue(context, 'http://accounts.test')
    queue.enqueue(target, check, { a: 1 }, [])
    queue.enqueue(target, check, { a: 2 }, [])
    await jest.advanceTimersByTimeAsync(MISS_TIMEOUT_MS)
    expect(aborted).toBe(true)
    expect(global.fetch).toHaveBeenCalledTimes(2)
    queue.close()
  } finally {
    jest.useRealTimers()
  }
})
