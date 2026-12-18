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

import core from '@hcengineering/core'
import { createRestClient } from '../rest/rest'

const originalFetch = globalThis.fetch
const optionsClient = (options: { signal?: AbortSignal, retry?: boolean }): ReturnType<typeof createRestClient> =>
  createRestClient('http://x.test', 'ws', 'token', undefined, options)

afterEach(() => {
  globalThis.fetch = originalFetch
})

test.each(['findOne', 'tx'] as const)('%s does not retry or wait on 429 with retry:false', async (method) => {
  const fetchMock = jest
    .fn()
    .mockResolvedValueOnce(new Response('', { status: 429, headers: { 'Retry-After-ms': '1' } }))
    .mockResolvedValue(new Response(method === 'tx' ? '{}' : '[]', { status: 200 }))
  globalThis.fetch = fetchMock as any
  const client = optionsClient({ retry: false })
  const call = method === 'tx' ? client.tx({} as any) : client.findOne(core.class.Space, {})
  await expect(call).rejects.toBeDefined()
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

test('retry:false never repeats a POST after an ambiguous network failure', async () => {
  const fetchMock = jest.fn().mockRejectedValueOnce(new Error('connection lost')).mockResolvedValue(new Response('{}'))
  globalThis.fetch = fetchMock as any
  await expect(optionsClient({ retry: false }).tx({} as any)).rejects.toThrow('connection lost')
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

test('signal reaches both the read and write requests', async () => {
  const controller = new AbortController()
  const fetchMock = jest.fn().mockResolvedValueOnce(new Response('[]')).mockResolvedValueOnce(new Response('{}'))
  globalThis.fetch = fetchMock as any
  const client = optionsClient({ signal: controller.signal, retry: false })
  await client.findOne(core.class.Space, {})
  await client.tx({} as any)
  expect(fetchMock.mock.calls[0][1].signal).toBe(controller.signal)
  expect(fetchMock.mock.calls[1][1].signal).toBe(controller.signal)
})

test.each(['findOne', 'tx'] as const)('abort cancels an in-flight %s without another attempt', async (method) => {
  const controller = new AbortController()
  const fetchMock = jest.fn(
    async (_url, init: RequestInit) =>
      await new Promise((_resolve, reject) => {
        init.signal?.addEventListener(
          'abort',
          () => {
            reject(init.signal?.reason)
          },
          { once: true }
        )
      })
  )
  globalThis.fetch = fetchMock as any
  const client = optionsClient({ signal: controller.signal })
  const request = method === 'tx' ? client.tx({} as any) : client.findOne(core.class.Space, {})
  // tx first checks its adaptive rate limit before starting fetch.
  await Promise.resolve()
  expect(fetchMock).toHaveBeenCalledTimes(1)
  controller.abort()
  await expect(request).rejects.toMatchObject({ name: 'AbortError' })
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

test('abort interrupts a long 429 wait and does not retry', async () => {
  jest.useFakeTimers()
  try {
    const controller = new AbortController()
    const fetchMock = jest
      .fn()
      .mockResolvedValue(new Response('', { status: 429, headers: { 'Retry-After-ms': '60000' } }))
    globalThis.fetch = fetchMock as any
    const request = optionsClient({ signal: controller.signal }).findOne(core.class.Space, {})
    await Promise.resolve()
    await Promise.resolve()
    controller.abort()
    await expect(request).rejects.toMatchObject({ name: 'AbortError' })
    await jest.advanceTimersByTimeAsync(60000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(jest.getTimerCount()).toBe(0)
  } finally {
    jest.useRealTimers()
  }
})

test('abort interrupts a network-error backoff', async () => {
  jest.useFakeTimers()
  try {
    const controller = new AbortController()
    const fetchMock = jest.fn().mockRejectedValue(new Error('offline'))
    globalThis.fetch = fetchMock as any
    const request = optionsClient({ signal: controller.signal }).findOne(core.class.Space, {})
    await Promise.resolve()
    await Promise.resolve()
    controller.abort()
    await expect(request).rejects.toMatchObject({ name: 'AbortError' })
    await jest.advanceTimersByTimeAsync(1000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(jest.getTimerCount()).toBe(0)
  } finally {
    jest.useRealTimers()
  }
})

test('without options an ambiguous failure retains the existing retry behavior', async () => {
  const fetchMock = jest.fn().mockRejectedValueOnce(new Error('temporary')).mockResolvedValue(new Response('{}'))
  globalThis.fetch = fetchMock as any
  await expect(createRestClient('http://x.test', 'ws', 'token').tx({} as any)).resolves.toEqual({})
  expect(fetchMock).toHaveBeenCalledTimes(2)
})
