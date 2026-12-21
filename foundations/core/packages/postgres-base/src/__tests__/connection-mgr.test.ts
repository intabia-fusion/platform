//
// Copyright © 2026 TraceX SAS.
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

import { ConnectionMgr, createDBClient, type DBClient } from '../index'
import type postgres from 'postgres'

it('binds boolean arrays as arrays while preserving scalar booleans', async () => {
  const array = jest.fn().mockReturnValue('typed-array')
  const unsafe = jest.fn().mockResolvedValue([])
  const sql = { array, unsafe } as unknown as postgres.Sql
  await createDBClient(sql).execute('SELECT $1::boolean[], $2::boolean', [[true, false], true])
  expect(array).toHaveBeenCalledWith([true, false], 16)
  expect(unsafe.mock.calls[0][1]).toEqual(['typed-array', true])
  const ordinary = [['a', 'b'], true]
  await createDBClient(sql).execute('SELECT $1::text[], $2::boolean', ordinary)
  expect(unsafe.mock.calls[1][1]).toBe(ordinary)
})

describe('ConnectionMgr shutdown', () => {
  it.each([undefined, 'workspace'])('releases an in-flight reservation after close(%s)', async (mgrId) => {
    const release = jest.fn()
    const reserved: DBClient = {
      execute: jest.fn<ReturnType<DBClient['execute']>, Parameters<DBClient['execute']>>(),
      release,
      reserve: jest.fn<ReturnType<DBClient['reserve']>, []>(),
      raw: jest.fn<ReturnType<DBClient['raw']>, []>()
    }
    const pool: DBClient = { ...reserved, release: jest.fn(), reserve: jest.fn().mockResolvedValue(reserved) }
    const manager = new ConnectionMgr(pool)
    manager.getConnection('request', 'workspace')
    let finish: () => void = () => {}
    const pending = new Promise<void>((resolve) => {
      finish = resolve
    })
    let markStarted: () => void = () => {}
    const started = new Promise<void>((resolve) => {
      markStarted = resolve
    })
    const request = manager.retry('request', 'workspace', async () => {
      markStarted()
      await pending
      return 'done'
    })
    await started

    manager.close(mgrId)
    expect(release).not.toHaveBeenCalled()
    finish()
    await expect(request).resolves.toBe('done')

    expect(release).toHaveBeenCalledTimes(1)
  })
})

/** Fake pool: reserve() waits for a free connection, like postgres.js. */
function createPool (max: number): {
  client: DBClient
  stats: { reserved: number, maxReserved: number, totalReserves: number, overlaps: number }
} {
  // overlaps: BEGIN on a connection that already has an open transaction.
  const stats = { reserved: 0, maxReserved: 0, totalReserves: 0, overlaps: 0 }
  const waiters: Array<() => void> = []
  const execute = async (): Promise<any> => {
    await new Promise((resolve) => setTimeout(resolve, 5))
    return Object.assign([], { count: 0 })
  }
  const reserved = (): DBClient => {
    let released = false
    let inTx = false
    return {
      execute: async (query: string) => {
        if (query.startsWith('BEGIN')) {
          if (inTx) stats.overlaps++
          inTx = true
        } else if (query.startsWith('COMMIT') || query.startsWith('ROLLBACK')) {
          inTx = false
        }
        return await execute()
      },
      raw: () => undefined as any,
      reserve: async () => {
        throw new Error('nested reserve')
      },
      release: () => {
        if (released) return
        released = true
        stats.reserved--
        waiters.shift()?.()
      }
    }
  }
  const client: DBClient = {
    execute,
    raw: () => undefined as any,
    release: () => {},
    reserve: async () => {
      while (stats.reserved >= max) {
        await new Promise<void>((resolve) => waiters.push(resolve))
      }
      stats.reserved++
      stats.totalReserves++
      stats.maxReserved = Math.max(stats.maxReserved, stats.reserved)
      return reserved()
    }
  }
  return { client, stats }
}

async function withTimeout<T> (p: Promise<T>, ms = 2000): Promise<T> {
  let timer: any
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error('timeout'))
    }, ms)
  })
  try {
    return await Promise.race([p, timeout])
  } finally {
    clearTimeout(timer)
  }
}

describe('ConnectionMgr managed contexts', () => {
  it('holds a single connection for concurrent queries of one context', async () => {
    const { client, stats } = createPool(10)
    const mgr = new ConnectionMgr(client)
    mgr.getConnection('req', 'm', true)

    await Promise.all(
      Array.from({ length: 5 }, async () => await mgr.retry('req', 'm', async (c) => await c.execute('q')))
    )

    expect(stats.totalReserves).toBe(1)
    expect(stats.reserved).toBe(1)
    mgr.release('req')
    expect(stats.reserved).toBe(0)
  })

  it('does not deadlock when concurrent requests exceed the pool', async () => {
    // Previously each context held a connection and waited for another one.
    const { client, stats } = createPool(2)
    const mgr = new ConnectionMgr(client)
    const requests = Array.from({ length: 2 }, async (_, i) => {
      const id = `req-${i}`
      mgr.getConnection(id, 'm', true)
      try {
        await mgr.retry(id, 'm', async (c) => await c.execute('first'))
        await Promise.all([
          mgr.write(id, 'm', async (c) => await c.execute('w')),
          mgr.retry(id, 'm', async (c) => await c.execute('r'))
        ])
      } finally {
        mgr.release(id)
      }
    })

    await withTimeout(Promise.all(requests))

    expect(stats.maxReserved).toBeLessThanOrEqual(2)
    expect(stats.reserved).toBe(0)
  })

  it('reuses the held connection for a nested call instead of waiting for itself', async () => {
    const { client, stats } = createPool(2)
    const mgr = new ConnectionMgr(client)
    mgr.getConnection('req', 'm', true)

    await withTimeout(
      mgr.retry('req', 'm', async (outer) => {
        await mgr.retry('req', 'm', async (inner) => {
          expect(inner).toBe(outer)
          return await inner.execute('nested')
        })
      })
    )

    expect(stats.totalReserves).toBe(1)
    mgr.release('req')
  })

  it.each([
    ['retry', 'first-adapter'],
    ['write', 'first-adapter'],
    ['retry', 'second-adapter'],
    ['write', 'second-adapter']
  ] as const)('rejects a nested %s after release when called by %s', async (method, adapterId) => {
    const { client, stats } = createPool(1)
    const mgr = new ConnectionMgr(client)
    mgr.getConnection('req', 'first-adapter')

    await mgr.retry('req', adapterId, async () => {
      mgr.release('req')
      expect(stats.reserved).toBe(1)
      const reserve = jest.spyOn(client, 'reserve').mockRejectedValue(new Error('Unexpected second reserve'))
      const nested = jest.fn(async () => 'unexpected nested callback')
      try {
        await expect(mgr[method]('req', adapterId, nested)).rejects.toThrow('PostgreSQL context has been released')
        expect(nested).not.toHaveBeenCalled()
        expect(reserve).not.toHaveBeenCalled()
      } finally {
        reserve.mockRestore()
      }
    })
    expect(stats.reserved).toBe(0)
  })

  it('retries the whole managed write when a nested read fails with a serialization error', async () => {
    const { client } = createPool(1)
    const mgr = new ConnectionMgr(client)
    mgr.getConnection('req', 'm')

    let writeAttempts = 0
    let readAttempts = 0
    try {
      await mgr.write('req', 'm', async (outer) => {
        writeAttempts++
        await mgr.retry('req', 'm', async (inner) => {
          expect(inner).toBe(outer)
          readAttempts++
          if (readAttempts === 1) {
            throw Object.assign(new Error('Serialization failure'), { code: '40001' })
          }
          if (writeAttempts === 1) {
            throw Object.assign(new Error('Current transaction is aborted'), { code: '25P02' })
          }
          await inner.execute('nested')
        })
      })

      expect(writeAttempts).toBe(2)
      expect(readAttempts).toBe(2)
    } finally {
      mgr.release('req')
    }
  })

  it('returns a connection acquired after close', async () => {
    const { client, stats } = createPool(1)
    const held = await client.reserve()
    const mgr = new ConnectionMgr(client)
    mgr.getConnection('req', 'm')
    const running = mgr.retry('req', 'm', async (c) => await c.execute('q'))
    await new Promise((resolve) => setTimeout(resolve, 0))
    mgr.close('m')
    held.release()
    await withTimeout(running)
    expect(stats.reserved).toBe(0)
  })

  it('rejects nested writes', async () => {
    const { client } = createPool(1)
    const mgr = new ConnectionMgr(client)
    mgr.getConnection('req', 'm')
    try {
      await mgr.retry('req', 'm', async () => {
        await expect(mgr.write('req', 'm', async () => {})).rejects.toThrow('Nested writes are not supported')
      })
    } finally {
      mgr.release('req')
    }
  })

  it('returns the connection after the running action when released mid-flight', async () => {
    const { client, stats } = createPool(2)
    const mgr = new ConnectionMgr(client)
    mgr.getConnection('req', 'm', true)

    let resume = (): void => {}
    const running = mgr.retry('req', 'm', async () => {
      await new Promise<void>((resolve) => {
        resume = resolve
      })
    })
    await new Promise((resolve) => setTimeout(resolve, 0))
    mgr.release('req')
    expect(stats.reserved).toBe(1)

    resume()
    await running
    expect(stats.reserved).toBe(0)
  })

  it('does not give a running connection to a retry after the context is released', async () => {
    const { client, stats } = createPool(4)
    const mgr = new ConnectionMgr(client)
    mgr.getConnection('req', 'm', true)

    // B fails with a retryable error and backs off...
    let attempts = 0
    let onFailed = (): void => {}
    const failed = new Promise<void>((resolve) => {
      onFailed = resolve
    })
    const b = mgr.write('req', 'm', async (c) => {
      if (attempts++ === 0) {
        onFailed()
        throw Object.assign(new Error('retry'), { code: '40001' })
      }
      await c.execute('b')
    })
    await failed

    // ...while A holds the connection inside a transaction, and the context is released.
    let unblock = (): void => {}
    let onStarted = (): void => {}
    const started = new Promise<void>((resolve) => {
      onStarted = resolve
    })
    const a = mgr.write('req', 'm', async (c) => {
      onStarted()
      await new Promise<void>((resolve) => {
        unblock = resolve
      })
      await c.execute('a')
    })
    await started
    mgr.release('req')
    await new Promise((resolve) => setTimeout(resolve, 60)) // B retries now
    unblock()

    await withTimeout(Promise.all([a, b]))
    expect(attempts).toBe(2)
    expect(stats.overlaps).toBe(0)
    expect(stats.reserved).toBe(0)
  })

  it('keeps unmanaged writes reserving and releasing per call', async () => {
    const { client, stats } = createPool(2)
    const mgr = new ConnectionMgr(client)

    await mgr.write(undefined, 'm', async (c) => await c.execute('w'))
    await mgr.write(undefined, 'm', async (c) => await c.execute('w'))

    expect(stats.totalReserves).toBe(2)
    expect(stats.reserved).toBe(0)
  })
})
