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
import type { Doc } from '@hcengineering/core'
import { createReportFlowRuntime } from '../components/reportFlowRuntime'

const mockSubscriptions: Array<{ callback?: (rows: unknown[]) => void, unsubscribe: jest.Mock }> = []
jest.mock('@hcengineering/presentation', () => ({
  getClient: () => ({ findAll: async () => [] }),
  createQuery: () => {
    const sub: { callback?: (rows: unknown[]) => void, unsubscribe: jest.Mock } = { unsubscribe: jest.fn() }
    mockSubscriptions.push(sub)
    return {
      query: (_class: unknown, _filter: unknown, callback: (rows: unknown[]) => void) => {
        sub.callback = callback
      },
      unsubscribe: sub.unsubscribe
    }
  }
}))

test('history changes update the flow and subscriptions are removed', async () => {
  const update = jest.fn()
  const runtime = createReportFlowRuntime(
    'UTC',
    update,
    (error) => {
      throw new Error(error)
    },
    true,
    true
  )
  const now = Date.now()
  runtime.setIssues([{ _id: 'a', status: 'open', createdOn: now - 1000, modifiedOn: now }] as unknown as Doc[])
  await Promise.resolve()
  mockSubscriptions[0].callback?.([
    { _id: 'open', category: 'task:statusCategory:Active' },
    { _id: 'won', category: 'task:statusCategory:Won' }
  ])
  mockSubscriptions[1].callback?.([])
  const before = update.mock.calls.at(-1)?.[0][0]
  mockSubscriptions[1].callback?.([
    { attachedTo: 'a', modifiedOn: now, attributeUpdates: { attrClass: 'tracker:class:IssueStatus', set: ['won'] } }
  ])
  const after = update.mock.calls.at(-1)?.[0][0]
  const enriched = update.mock.calls.at(-1)?.[1][0]
  expect(before.closed).toBe(0)
  expect(after.closed).toBe(1)
  expect(enriched.statusCategory).toBe('task:statusCategory:Active')
  expect(enriched.statusHistory).toEqual([{ time: now, status: 'won', category: 'task:statusCategory:Won' }])
  runtime.setIssues([{ _id: 'b', status: 'open', createdOn: now, modifiedOn: now }] as unknown as Doc[])
  expect(mockSubscriptions[1].unsubscribe).toHaveBeenCalled()
  runtime.dispose()
  expect(mockSubscriptions[0].unsubscribe).toHaveBeenCalled()
  expect(mockSubscriptions[2].unsubscribe).toHaveBeenCalled()
})

test('legacy flow leaves issue rows unchanged', async () => {
  const index = mockSubscriptions.length
  const update = jest.fn()
  const now = Date.now()
  const issues = [{ _id: 'a', status: 'open', createdOn: now, modifiedOn: now }] as unknown as Doc[]
  const runtime = createReportFlowRuntime('UTC', update, (error) => {
    throw new Error(error)
  })
  runtime.setIssues(issues)
  await Promise.resolve()
  mockSubscriptions[index].callback?.([{ _id: 'open', category: 'task:statusCategory:Active' }])
  mockSubscriptions[index + 1].callback?.([])
  expect(update.mock.calls.at(-1)?.[1]).toBe(issues)
  runtime.dispose()
})
