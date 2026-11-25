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
import { createReportQueryRuntime } from '../components/reportQueryRuntime'
import { parseReportSource, type ReportSource } from '../components/reportSource'

let mockComputed: Record<string, unknown> = {}
const mockFindAll = jest.fn(async () => [])
jest.mock('@hcengineering/platform', () => ({
  ...jest.requireActual('@hcengineering/platform'),
  getResource: async () => () => ({ query: async () => mockComputed, clear: () => {}, dispose: () => {} })
}))
jest.mock('@hcengineering/presentation', () => ({
  createQuery: () => ({
    query: (_class: unknown, _query: unknown, callback: (rows: unknown[]) => void) => {
      const rows: unknown[] = []
      callback(rows)
    },
    unsubscribe: () => {}
  }),
  getClient: () => ({
    getHierarchy: () => ({ getAllAttributes: () => new Map([['space', {}]]) }),
    findAll: mockFindAll
  })
}))
jest.mock('../components/reportFlowRuntime', () => ({
  createReportFlowRuntime: (_zone: string, update: (rows: unknown[]) => void) => ({
    setIssues: () => {
      update([])
    },
    dispose: () => {}
  })
}))

const condition = (mode: string, value: unknown[]): Record<string, unknown> => ({
  key: { _class: 'tracker:class:Issue', key: 'space' },
  mode,
  modes: [],
  value,
  index: 1
})
const source = (filter: unknown): ReportSource =>
  parseReportSource(
    JSON.stringify({
      name: 'issues',
      class: 'tracker:class:Issue',
      filter,
      timeZone: 'UTC',
      format: 'mermaid',
      template: 'xychart-beta\n{{issues.openByMonth}}'
    })
  )

test.each([
  ['is one', 'view:filter:FilterObjectIn', ['one'], { $in: ['one'] }],
  ['is multiple', 'view:filter:FilterObjectIn', ['one', 'two'], { $in: ['one', 'two'] }],
  ['is not one', 'view:filter:FilterObjectNin', ['one'], { $nin: ['one'] }],
  ['is not multiple', 'view:filter:FilterObjectNin', ['one', 'two'], { $nin: ['one', 'two'] }],
  ['value is', 'view:filter:FilterValueIn', [['ONE', ['one']]], { $in: ['one'] }],
  [
    'value is not',
    'view:filter:FilterValueNin',
    [
      ['ONE', ['one']],
      ['TWO', ['two']]
    ],
    { $nin: ['one', 'two'] }
  ],
  ['empty intersection', 'view:filter:FilterObjectIn', ['one'], { $in: [] }]
])('historical query accepts %s without changing the calculated filter', async (_label, mode, values, space) => {
  mockFindAll.mockClear()
  mockComputed = { space }
  const parsed = source([condition(mode as string, values as unknown[])])
  await new Promise<void>((resolve) => {
    const runtime = createReportQueryRuntime((snapshot) => {
      if (snapshot.queryStates.issues !== undefined && !snapshot.queryStates.issues.loading) {
        runtime.dispose()
        resolve()
      }
    })
    runtime.run(parsed)
  })
  expect(mockFindAll).toHaveBeenCalledWith('tracker:class:Issue', { space }, expect.anything())
})

test.each([{}, { space: { $nin: [] } }])('does not load an unbounded historical query %j', async (computed) => {
  mockFindAll.mockClear()
  mockComputed = computed
  const parsed = source([condition('view:filter:FilterObjectNin', ['one'])])
  const error = await new Promise<string>((resolve) => {
    const runtime = createReportQueryRuntime((snapshot) => {
      if ((snapshot.queryStates.issues?.error ?? '') !== '') {
        runtime.dispose()
        resolve(snapshot.queryStates.issues.error)
      }
    })
    runtime.run(parsed)
  })
  expect(error).toBe('Historical charts require a project')
  expect(mockFindAll).not.toHaveBeenCalled()
})

test.each([
  ['empty is', [condition('view:filter:FilterValueIn', [])]],
  ['empty is not', [condition('view:filter:FilterValueNin', [])]],
  ['no filters', []],
  [
    'other filter',
    [{ ...condition('view:filter:FilterValueIn', ['open']), key: { _class: 'tracker:class:Issue', key: 'status' } }]
  ],
  ['legacy empty', {}]
])('empty project selection %s is empty without a wide query', async (_label, filter) => {
  mockFindAll.mockClear()
  mockComputed = {}
  const parsed = source(filter)
  const snapshot = await new Promise<Parameters<Parameters<typeof createReportQueryRuntime>[0]>[0]>((resolve) => {
    const runtime = createReportQueryRuntime((state) => {
      if (state.queryStates.issues !== undefined && !state.queryStates.issues.loading) {
        runtime.dispose()
        resolve(state)
      }
    })
    runtime.run(parsed)
  })
  expect(snapshot.queryStates.issues.error).toBe('')
  expect(snapshot.results.issues).toEqual([])
  expect(mockFindAll).not.toHaveBeenCalled()
})

test('preserves scalar project filters', async () => {
  mockFindAll.mockClear()
  const parsed = source({ space: 'one' })
  await new Promise<void>((resolve) => {
    const runtime = createReportQueryRuntime((state) => {
      if (state.queryStates.issues !== undefined && !state.queryStates.issues.loading) {
        runtime.dispose()
        resolve()
      }
    })
    runtime.run(parsed)
  })
  expect(mockFindAll).toHaveBeenCalledWith('tracker:class:Issue', { space: 'one' }, expect.anything())
})
