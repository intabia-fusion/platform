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
import { reportPreview } from '../components/reportPreview'
import { parseReportSource } from '../components/reportSource'
import { runReportTransform } from '../components/reportTransform'

jest.mock('../components/reportTransform', () => ({ runReportTransform: jest.fn() }))

it('renders transform results from the supplied snapshot', async () => {
  const source = parseReportSource(
    JSON.stringify({
      name: 'issues',
      class: 'tracker:class:Issue',
      filter: [],
      history: true,
      transform: 'script',
      format: 'mermaid',
      template: 'xychart-beta\nbar {{ result.values | json }}'
    })
  )
  const rows = { issues: [] }
  const context = { asOf: 123, timeZone: 'UTC' }
  jest.mocked(runReportTransform).mockResolvedValueOnce({ values: [1, 2] })
  expect((await reportPreview(source, rows, {}, undefined, {}, context)).value).toBe('xychart-beta\nbar [1,2]')
  expect(runReportTransform).toHaveBeenCalledWith('script', rows, context, undefined)
  jest.mocked(runReportTransform).mockResolvedValueOnce({ values: ['</svg>'] })
  expect((await reportPreview(source, rows, {}, undefined, {}, context)).error).toBe('Unsafe Mermaid value')
  expect(() => parseReportSource(JSON.stringify({ ...source, history: 'yes' }))).toThrow('Invalid history')
})

it('rejects remote images and recognizes empty charts', async () => {
  const base = { name: 'issues', class: '', filter: [], transform: 'script' }
  jest.mocked(runReportTransform).mockResolvedValue({ values: [] })
  const markdown = parseReportSource(
    JSON.stringify({
      ...base,
      format: 'markdown',
      template: '![x][image]\n[image]: https://example.com/{{ result.values | json }}'
    })
  )
  expect((await reportPreview(markdown, { issues: [] }, {}, undefined)).error).toBe('Unsafe Markdown output')
  const chart = parseReportSource(
    JSON.stringify({ ...base, format: 'mermaid', template: 'xychart-beta\nbar {{ result.values | json }}' })
  )
  expect((await reportPreview(chart, { issues: [] }, {}, undefined)).empty).toBe(true)
})

it('renders result loops safely and limits their output', async () => {
  const base = {
    name: 'issues',
    class: '',
    filter: [],
    transform: 'script',
    format: 'markdown',
    template: '{% for item in result.items %}- {{item.title}}\n{% endfor %}'
  }
  const source = parseReportSource(JSON.stringify(base))
  jest.mocked(runReportTransform).mockResolvedValueOnce({ items: [{ title: '*hello*' }, { title: 'second' }] })
  expect((await reportPreview(source, { issues: [] }, {}, undefined)).value).toBe('- \\*hello\\*\n- second\n')
  jest
    .mocked(runReportTransform)
    .mockResolvedValueOnce({ items: Array.from({ length: 1000 }, () => ({ title: 'a'.repeat(1100) })) })
  expect((await reportPreview(source, { issues: [] }, {}, undefined)).error).toBe('Report exceeds output limit')
  expect(() =>
    parseReportSource(
      JSON.stringify({ ...base, template: '{% for item in result.items %}{{other.title}}{% endfor %}' })
    )
  ).toThrow('Invalid loop field')
  expect(() => parseReportSource(JSON.stringify({ ...base, format: 'table' }))).toThrow(
    'Transform requires a text format'
  )
  expect(() => parseReportSource(JSON.stringify({ ...base, history: true }))).toThrow('History requires issues')
})
