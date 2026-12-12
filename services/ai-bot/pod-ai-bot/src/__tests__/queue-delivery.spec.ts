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
import { QueueTopic } from '@hcengineering/server-core'
import { startEventRouter, startSttIngest } from '../queue'

jest.mock('../config', () => ({ __esModule: true, default: { AIProviders: [], DefaultLevel: 'test' } }))
jest.mock('../pipeline', () => ({
  providerTopics: () => ['llm-test'],
  dispatch: () => ({ topic: 'llm-test', level: 'test' })
}))
jest.mock('../llms/modelRegistry', () => ({ registryForFeature: () => [] }))

describe('queue delivery boundaries', () => {
  it('routes one event per consumer callback and propagates send failures', async () => {
    const handlers = new Map<string, any>()
    const send = jest.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('send failed'))
    const queue = {
      createTopic: jest.fn(),
      getProducer: () => ({ send }),
      createConsumer: (_ctx: any, topic: string, _group: string, handler: any) => handlers.set(topic, handler),
      createBatchConsumer: jest.fn()
    }
    const boot: any = { ctx: { error: jest.fn() }, queue, onClose: [] }
    await startEventRouter(boot)
    const handler = handlers.get(QueueTopic.AIQueue)
    const first = { workspace: 'ws', value: { feature: 'chat', id: 'first' } }
    const second = { workspace: 'ws', value: { feature: 'chat', id: 'second' } }
    await handler(boot.ctx, first)
    await expect(handler(boot.ctx, second)).rejects.toThrow('send failed')
    expect(send.mock.calls.map((call: any[]) => call[2][0].event.id)).toEqual(['first', 'second'])
    expect(queue.createBatchConsumer).not.toHaveBeenCalled()
  })

  it('consumes meeting events individually', async () => {
    const queue = {
      createTopic: jest.fn(),
      getProducer: () => ({}),
      createConsumer: jest.fn(),
      createBatchConsumer: jest.fn()
    }
    const boot: any = {
      ctx: {},
      queue,
      aiControl: { setSummaryProducer: jest.fn(), setTranscriptionProducer: jest.fn() },
      onClose: []
    }
    await startSttIngest(boot)
    expect(queue.createConsumer.mock.calls[0][1]).toBe(QueueTopic.LoveQueue)
    expect(queue.createBatchConsumer).not.toHaveBeenCalled()
  })
})
