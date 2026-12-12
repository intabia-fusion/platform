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
import { QueueTopic } from '@hcengineering/server-core'
import { WorkspaceManager } from '../manager'
import { ratingEvents } from '../types'

describe('rating queue delivery', () => {
  it('batches transactions by workspace and propagates send failures', async () => {
    const consumers = new Map<string, { handler: any, options: any }>()
    const send = jest.fn().mockRejectedValue(new Error('send failed'))
    const queue = {
      createTopic: jest.fn(),
      getProducer: () => ({ send }),
      getClientId: () => 'test',
      createConsumer: jest.fn(),
      createBatchConsumer: (_ctx: any, topic: string, _group: string, handler: any, options: any) =>
        consumers.set(topic, { handler, options })
    }
    const ctx = { error: jest.fn(), info: jest.fn() }
    const manager = Object.create(WorkspaceManager.prototype)
    Object.assign(manager, {
      ctx,
      opt: { queue },
      calculators: new Map(),
      sysHierarchy: { findDomain: () => undefined },
      ignoreDomains: new Map()
    })
    await manager.startRatingCalculator()
    clearInterval(manager.shutdownInterval)
    const tx = { _class: core.class.TxCreateDoc, objectClass: 'class', objectSpace: 'space' }
    const message = { workspace: 'ws', value: tx }
    const consumer = consumers.get(QueueTopic.Tx) as any
    expect(consumer.options.batchBoundary(message, message)).toBe(false)
    expect(consumer.options.batchBoundary(message, { ...message, workspace: 'other' })).toBe(true)
    await expect(consumer.handler(ctx, [message, message])).rejects.toThrow('send failed')
    expect(send).toHaveBeenCalledWith(ctx, 'ws', [ratingEvents.calculate(tx as any), ratingEvents.calculate(tx as any)])
    clearTimeout(manager.txInformer)
  })

  it('processes calculation and reindex groups in order', async () => {
    const consumers = new Map<string, { handler: any, options: any }>()
    const queue = {
      createTopic: jest.fn(),
      getProducer: jest.fn(),
      getClientId: () => 'test',
      createConsumer: jest.fn(),
      createBatchConsumer: (_ctx: any, topic: string, _group: any, handler: any, options: any) =>
        consumers.set(topic, { handler, options })
    }
    const calls: string[] = []
    const manager = Object.create(WorkspaceManager.prototype)
    Object.assign(manager, {
      ctx: {},
      opt: { queue },
      calculators: new Map(),
      restoring: new Set(),
      withRating: async (_ctx: any, _ws: any, _create: any, op: any) =>
        await op({
          calculate: async (_ctx: any, txes: any[]) => {
            calls.push(`calculate ${txes.length}`)
          },
          dropWorkspace: async () => {
            calls.push('reindex')
          },
          recalculateAll: async () => {}
        })
    })
    await manager.startRatingCalculator()
    clearInterval(manager.shutdownInterval)
    const ctx = { info: jest.fn(), with: async (_name: any, _data: any, fn: any) => await fn(ctx) }
    const control = { heartbeat: jest.fn() }
    const consumer = consumers.get('rating') as any
    const calculate = { workspace: 'ws', value: ratingEvents.calculate({} as any) }
    const reindex = { workspace: 'ws', value: ratingEvents.reindex() }
    expect(consumer.options.batchBoundary(calculate, calculate)).toBe(false)
    expect(consumer.options.batchBoundary(calculate, reindex)).toBe(true)
    expect(consumer.options.batchBoundary(reindex, calculate)).toBe(true)
    expect(consumer.options.batchBoundary(calculate, { ...calculate, workspace: 'other' })).toBe(true)
    await consumer.handler(ctx, [calculate, calculate], control)
    await consumer.handler(ctx, [reindex], control)
    await consumer.handler(ctx, [calculate], control)
    expect(calls).toEqual(['calculate 2', 'reindex', 'calculate 1'])
  })
})
