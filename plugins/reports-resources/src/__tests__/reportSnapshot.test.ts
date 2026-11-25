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
import { createReportSnapshot, parseReportSnapshot, REPORT_SNAPSHOT_MAX_BYTES } from '../components/reportSnapshot'
import { reportPreview } from '../components/reportPreview'
import { runReportTransform } from '../components/reportTransform'
import type { ReportSource } from '../components/reportSource'

jest.mock('../components/reportTransform', () => ({ runReportTransform: jest.fn() }))

const source: ReportSource = {
  name: 'issues',
  class: 'tracker:class:Issue' as ReportSource['class'],
  filter: {},
  fields: ['title', 'labels'],
  format: 'markdown',
  template: '{{issues.count}}'
}
const context = { asOf: Date.UTC(2025, 0, 1), timeZone: 'UTC' }

test('stores all result rows with only selected fields and unchanged values', () => {
  const rows = Array.from({ length: 1201 }, (_, index) => ({
    _id: String(index), title: `Issue ${index}`, labels: ['one', 'two'], secret: 'private'
  })) as unknown as Doc[]
  const snapshot = createReportSnapshot(source, { issues: rows }, context)
  expect(snapshot.results.issues).toHaveLength(1201)
  expect(snapshot.results.issues[0]).toEqual({ title: 'Issue 0', labels: ['one', 'two'] })
  expect(Object.keys(snapshot)).not.toContain('flowResults')
  expect(parseReportSnapshot(JSON.stringify(snapshot), source)).toEqual(snapshot)
})

test('allows changing templates while keeping captured rows', async () => {
  const row = { title: 'Issue', labels: [] } as unknown as Doc
  const snapshot = createReportSnapshot(source, { issues: [row] }, context)
  const edited = { ...source, template: 'Count: {{issues.count}}' }
  const stored = parseReportSnapshot(JSON.stringify(snapshot), edited)
  expect((await reportPreview(edited, stored.results, {}, undefined, {}, context)).value).toBe('Count: 1')
})

test('passes captured selected fields to an edited transform', async () => {
  const row = { _id: 'private-id', title: 'Issue', labels: [] } as unknown as Doc
  const snapshot = createReportSnapshot(source, { issues: [row] }, context)
  const edited = { ...source, transform: 'function transform(data) { return data.issues.length }', template: '{{result}}' }
  jest.mocked(runReportTransform).mockResolvedValue(1)
  const result = await reportPreview(edited, parseReportSnapshot(JSON.stringify(snapshot), edited).results, {}, undefined, {}, context)
  expect(result.value).toBe('1')
  expect(runReportTransform).toHaveBeenCalledWith(edited.transform, { issues: [{ title: 'Issue', labels: [] }] }, context, undefined)
})

test('rejects incompatible queries, corrupt rows and oversized data', () => {
  const snapshot = createReportSnapshot(source, { issues: [] }, context)
  expect(() => parseReportSnapshot(JSON.stringify(snapshot), { ...source, fields: ['priority'] })).toThrow('does not match')
  expect(() => parseReportSnapshot(' '.repeat(REPORT_SNAPSHOT_MAX_BYTES + 1), source)).toThrow('size limit')
  expect(() => parseReportSnapshot('{', source)).toThrow()
  expect(() => createReportSnapshot(source, {}, context)).toThrow('Missing query results')
  snapshot.results.issues = [{ title: 'Visible', secret: 'private' } as unknown as Doc]
  expect(() => parseReportSnapshot(JSON.stringify(snapshot), source)).toThrow('Invalid report snapshot field')
})

test('refuses historical data that is not present in the selected query fields', () => {
  expect(() => createReportSnapshot({ ...source, history: true }, { issues: [] }, context)).toThrow('Historical reports')
  expect(() => createReportSnapshot({ ...source, template: '{{issues.openByMonth}}' }, { issues: [] }, context)).toThrow('Historical reports')
})
