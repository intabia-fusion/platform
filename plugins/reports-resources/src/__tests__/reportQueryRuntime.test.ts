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
import { parseReportSource, renderReport } from '../components/reportSource'

const mockRows = Array.from({ length: 1501 }, (_, index) => ({ _id: String(index), priority: 1 }))
const mockFindAll = jest.fn(async () => mockRows)
const mockQuery = jest.fn((_class, _query, callback, options) => {
  callback(options.limit === undefined ? mockRows : mockRows.slice(0, options.limit))
})

jest.mock('@hcengineering/platform', () => ({
  ...jest.requireActual('@hcengineering/platform'),
  getResource: async () => () => ({ query: async () => ({}), clear: () => {}, dispose: () => {} })
}))
jest.mock('@hcengineering/presentation', () => ({
  createQuery: () => ({ query: mockQuery, unsubscribe: () => {} }),
  getClient: () => ({
    getHierarchy: () => ({ getAllAttributes: () => new Map([['priority', {}]]) }),
    findAll: mockFindAll
  })
}))

test('loads every row for counts and groups with and without projection', async () => {
  for (const format of ['mermaid', 'issue-table'] as const) {
    const source = parseReportSource(
      JSON.stringify({
        name: 'issues',
        class: 'tracker:class:Issue',
        filter: [],
        fields: ['priority'],
        ...(format === 'mermaid'
          ? { format, groupBy: 'priority', template: 'pie\n{{issues.groups}}' }
          : { format, template: '{{issues.count}}' })
      })
    )
    const snapshot = await new Promise<Parameters<Parameters<typeof createReportQueryRuntime>[0]>[0]>((resolve) => {
      const runtime = createReportQueryRuntime((state) => {
        if (state.queryStates.issues !== undefined && !state.queryStates.issues.loading) {
          runtime.dispose()
          resolve(state)
        }
      })
      runtime.run(source)
    })
    expect(snapshot.results.issues).toHaveLength(1501)
    const rendered = renderReport(source, snapshot.results, new Map([['1', 'Urgent']]))
    expect(rendered).toContain('1501')
    const options = mockQuery.mock.calls.at(-1)?.[3]
    expect(options.limit).toBeUndefined()
    if (format === 'mermaid') expect(options.projection.priority).toBe(1)
    else expect(options.projection).toBeUndefined()
  }
})
