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
import { parseReportSource, renderReport } from '../components/reportSource'
import { markdownToMarkup } from '@hcengineering/text-markdown'
import { applyReportPreset, createReportPreset, previousMonthIssues } from '../components/reportPresets'
import { runReportTransformRuntime as runReportTransform } from '../components/reportTransformRuntime'
import { reportFlow } from '../components/reportFlow'
import type { Doc, Status } from '@hcengineering/core'
import type { DocUpdateMessage } from '@hcengineering/activity'

describe('report source', () => {
  it('matches historical open counts including gaps and incomplete histories', async () => {
    const preset = await createReportPreset('openByMonth')
    const date = (value: string): number => Date.parse(value)
    const now = date('2026-05-15T00:00:00Z')
    const open = 'task:statusCategory:Active'
    const won = 'task:statusCategory:Won'
    const lost = 'task:statusCategory:Lost'
    const statuses = [
      { _id: 'open', category: open },
      { _id: 'won', category: won },
      { _id: 'lost', category: lost }
    ]
    const event = (id: string, time: string, status: string): any => ({
      attachedTo: id,
      modifiedOn: date(time),
      attributeUpdates: { attrClass: 'tracker:class:IssueStatus', set: [status] }
    })
    const messages = [
      event('a', '2026-02-01Z', 'won'),
      event('a', '2026-04-01Z', 'open'),
      event('a', '2026-05-20Z', 'lost')
    ]
    const issues = [
      { _id: 'a', createdOn: date('2026-01-01Z'), modifiedOn: date('2026-04-01Z'), status: 'open' },
      { _id: 'b', createdOn: date('2026-01-02Z'), modifiedOn: date('2026-02-02Z'), status: 'lost' },
      { _id: 'c', createdOn: date('2026-05-01Z'), modifiedOn: date('2026-05-01Z'), status: 'open' }
    ]
    const data = issues.map((issue) => ({
      ...issue,
      statusCategory: statuses.find((status) => status._id === issue.status)?.category,
      statusHistory: messages
        .filter((message) => message.attachedTo === issue._id)
        .map((message) => ({
          time: message.modifiedOn,
          status: message.attributeUpdates.set[0],
          category: statuses.find((status) => status._id === message.attributeUpdates.set[0])?.category
        }))
    }))
    const expected = reportFlow(
      issues as unknown as Doc[],
      messages as unknown as DocUpdateMessage[],
      statuses as unknown as Status[],
      'UTC',
      now
    )
    const result = await runReportTransform(
      preset.transform as string,
      { issues: data },
      { asOf: now, timeZone: 'UTC' }
    )
    expect(result).toEqual({ months: expected.map((row) => row.month), values: [2, 0, 0, 1, 2], max: 2 })
    expect((result as { values: number[] }).values).toEqual(expected.map((row) => row.open))
    expect(preset.timeZone).toBe('UTC')
  })
  it('counts each reopened issue once per month and switches presets', async () => {
    const preset = await createReportPreset('reopened')
    const timestamp = Date.parse('2026-02-10T00:00:00Z')
    const closed = 'task:statusCategory:Won'
    const open = 'task:statusCategory:Active'
    const issue = { statusHistory: [closed, open, closed, open].map((category) => ({ time: timestamp, category })) }
    const result = await runReportTransform(
      preset.transform as string,
      { issues: [issue] },
      { asOf: timestamp, timeZone: 'UTC' }
    )
    expect(result).toEqual({ months: ['2026-02'], values: [1], max: 1 })
    const participants = await createReportPreset('participants')
    const people = await runReportTransform(
      participants.transform as string,
      {
        time: [
          { date: Date.parse('2026-01-31T18:00:00Z'), employee: 'a' },
          { date: Date.parse('2026-02-01T00:00:00Z'), employee: 'a' },
          { date: Date.parse('2026-02-01T00:00:00Z'), employee: 'b' }
        ]
      },
      { asOf: timestamp, timeZone: 'Asia/Novosibirsk' }
    )
    expect(people).toEqual({ months: ['2026-02'], values: [2], max: 2 })
    const changed = applyReportPreset(preset, participants)
    expect(changed.queries?.find((query) => query.name === 'time')?.fields).toEqual(['date', 'employee'])
    expect(changed.transform).toContain('data.time')
    expect(() => parseReportSource(JSON.stringify(changed))).not.toThrow()
    const plain = applyReportPreset(changed, await createReportPreset('counter'))
    expect(plain.transform).toBeUndefined()
  })
  const source = {
    name: 'issues',
    class: 'tracker:class:Issue',
    filter: { status: 'open' },
    template: 'Total: {{issues.count}}'
  }
  it('renders fixed calendar months in the selected time zone', () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-05-15T00:00:00Z'))
    const time = {
      name: 'time',
      class: 'tracker:class:TimeSpendReport',
      filter: { space: 'project' },
      fields: ['date', 'value', 'employee'],
      timeZone: 'Asia/Novosibirsk',
      format: 'mermaid',
      template: 'xychart-beta\n{{time.hoursByMonth}}'
    }
    const rows = [
      { date: Date.UTC(2026, 0, 31, 18), value: 2, employee: 'a' },
      { date: Date.UTC(2026, 1, 1), value: -0.5, employee: 'a' },
      { date: Date.UTC(2026, 3, 1), value: 3, employee: 'b' },
      { date: Date.UTC(2026, 3, 2), value: 1 },
      { date: Date.UTC(2026, 5, 1), value: 100, employee: 'future' }
    ] as any
    expect(renderReport(parseReportSource(JSON.stringify(time)), rows)).toContain(
      'x-axis ["2026-02", "2026-03", "2026-04", "2026-05"]\ny-axis 0 --> 4\nbar [1.5, 0, 4, 0]'
    )
    const people = { ...time, template: 'xychart-beta\n{{time.peopleByMonth}}' }
    expect(renderReport(parseReportSource(JSON.stringify(people)), rows)).toContain('bar [1, 0, 1, 0]')
    expect(() => parseReportSource(JSON.stringify({ ...time, timeZone: 'bad-zone' }))).toThrow('Invalid time zone')
    expect(() => parseReportSource(JSON.stringify({ ...people, fields: ['date'] }))).toThrow(
      'Invalid chart query fields'
    )
    const history = {
      ...source,
      filter: { space: 'project' },
      timeZone: 'Asia/Novosibirsk',
      format: 'mermaid',
      template: 'xychart-beta\n{{issues.closedByMonth}}'
    }
    const flow = {
      issues: [
        { month: '2026-01', open: 3, closed: 1 },
        { month: '2026-03', open: 2, closed: 2 }
      ] as any
    }
    expect(
      renderReport(parseReportSource(JSON.stringify(history)), { issues: [{}] as any }, undefined, flow)
    ).toContain('bar [1, 0, 2]')
    const open = parseReportSource(JSON.stringify({ ...history, template: 'xychart-beta\n{{ issues.openByMonth }}' }))
    expect(renderReport(open, { issues: [{}] as any }, undefined, flow)).toContain('line [3, 0, 2]')
    expect(renderReport(parseReportSource(JSON.stringify(source)), { issues: [{}] as any }, undefined, flow)).toBe(
      'Total: 1'
    )
    expect(() => parseReportSource(JSON.stringify({ ...history, filter: {} }))).not.toThrow()
    jest.useRealTimers()
  })
  it('applies a chart example without losing an existing query or its filters', () => {
    const existing = parseReportSource(
      JSON.stringify({ ...source, name: 'open', fields: ['title'], template: '{{open.count}}' })
    )
    const example = parseReportSource(
      JSON.stringify({
        ...source,
        filter: [],
        format: 'mermaid',
        fields: ['priority'],
        template: 'xychart-beta\n{{issues.priorityBars}}'
      })
    )
    const updated = applyReportPreset(existing, example)
    expect(updated.filter).toEqual({ status: 'open' })
    expect(updated.fields).toEqual(['title', 'priority'])
    expect(updated.template).toBe('xychart-beta\n{{open.priorityBars}}')
    expect(() => parseReportSource(JSON.stringify(updated))).not.toThrow()

    const time = parseReportSource(
      JSON.stringify({ name: 'time', class: 'tracker:class:TimeSpendReport', filter: {}, template: '' })
    )
    const combined = applyReportPreset(time, example)
    expect(combined.queries?.[0].name).toBe('time')
    expect(combined.queries?.[0].filter).toEqual({})
    expect(combined.queries?.[1].name).toBe('issues')
    expect(combined.selectedQuery).toBe('issues')
    expect(() => parseReportSource(JSON.stringify(combined))).not.toThrow()
  })
  it('renders an empty selection', () => {
    expect(renderReport(parseReportSource(JSON.stringify(source)), 0)).toBe('Total: 0')
  })
  it('accepts an empty query and issue viewlets', () => {
    expect(
      parseReportSource(
        JSON.stringify({ ...source, class: '', filter: [], format: 'markdown', template: 'Здесь пока ничего нет' })
      ).class
    ).toBe('')
    for (const format of ['issue-table', 'issue-list', 'table']) {
      expect(parseReportSource(JSON.stringify({ ...source, format })).format).toBe(format)
    }
  })
  it('creates a previous calendar month filter across a year boundary', () => {
    const preset = previousMonthIssues(new Date(2026, 0, 31))
    const filter = (preset.filter as any[])[0]
    expect(filter.key.key).toBe('createdOn')
    expect(filter.value).toEqual([new Date(2025, 11, 1).getTime(), new Date(2025, 11, 31).getTime()])
    expect(parseReportSource(JSON.stringify(preset))).toEqual(preset)
  })
  it('rejects operators and invalid placeholders', () => {
    expect(() => parseReportSource(JSON.stringify({ ...source, filter: { status: { $ne: 'open' } } }))).toThrow()
    expect(() => parseReportSource(JSON.stringify({ ...source, template: '{{other.count}}' }))).toThrow()
    expect(() => parseReportSource(' '.repeat(65537))).toThrow()
    expect(() => parseReportSource(JSON.stringify({ ...source, filter: { constructor: 'bad' } }))).toThrow()
  })
  it('accepts structured filters while retaining scalar legacy filters', () => {
    const filter = {
      key: { _class: source.class, key: 'priority' },
      mode: 'view:filter:FilterValueIn',
      modes: ['view:filter:FilterValueIn'],
      value: [
        [1, [1]],
        [2, [2]]
      ],
      index: 1
    }
    expect(parseReportSource(JSON.stringify({ ...source, filter: [filter] })).filter).toEqual([filter])
    expect(parseReportSource(JSON.stringify(source)).filter).toEqual({ status: 'open' })
    expect(() => parseReportSource(JSON.stringify({ ...source, filter: [{ ...filter, value: 1 }] }))).toThrow(
      'Invalid filter'
    )
  })
  it('groups values without allowing Mermaid syntax in labels', () => {
    const grouped = parseReportSource(
      JSON.stringify({ ...source, format: 'mermaid', groupBy: 'title', template: 'pie\n{{issues.groups}}' })
    )
    const rows = [{ title: 'a"\n"injected" : 9' }, { title: 'a"\n"injected" : 9' }, { title: 'other' }] as any
    expect(renderReport(grouped, rows)).toBe(
      'pie\n"#97;#34;#10;#34;#105;#110;#106;#101;#99;#116;#101;#100;#34;#32;#58;#32;#57;" : 2\n"#111;#116;#104;#101;#114;" : 1'
    )
    expect(renderReport(grouped, [])).toBe('pie\n')
    expect(() => renderReport(grouped, [{ title: {} }] as any)).toThrow('Group values must be scalar')
  })
  it('validates formats and grouping', () => {
    const staticDiagram = parseReportSource(
      JSON.stringify({ ...source, class: '', filter: [], format: 'mermaid', template: 'mindmap\n  Root' })
    )
    expect(renderReport(staticDiagram, 0)).toBe('mindmap\n  Root')
    expect(() => parseReportSource(JSON.stringify({ ...source, format: 'html' }))).toThrow('Invalid format')
    expect(() => parseReportSource(JSON.stringify({ ...source, format: 'markdown', groupBy: 'title' }))).toThrow(
      'Grouping requires a Mermaid pie chart'
    )
    expect(() => parseReportSource(JSON.stringify({ ...source, template: '{{issues.groups}}' }))).toThrow(
      'Grouping requires groupBy'
    )
    expect(() =>
      parseReportSource(
        JSON.stringify({
          ...source,
          format: 'mermaid',
          groupBy: 'title',
          template: 'pie\nclick a "https://example.com"\n{{issues.groups}}'
        })
      )
    ).toThrow('Mermaid supports pie charts')
    expect(() =>
      parseReportSource(
        JSON.stringify({
          ...source,
          format: 'mermaid',
          groupBy: 'title',
          template: 'pie\ntitle <img src=x>\n{{issues.groups}}'
        })
      )
    ).toThrow('Mermaid supports pie charts')
    expect(renderReport(parseReportSource(JSON.stringify({ ...source, format: 'markdown' })), 2)).toBe('Total: 2')
    expect(
      parseReportSource(JSON.stringify({ ...source, format: 'table', fields: ['title', 'priority'] })).fields
    ).toEqual(['title', 'priority'])
  })
  it('renders selected fields as escaped Markdown list items', () => {
    const selected = parseReportSource(
      JSON.stringify({ ...source, fields: ['title'], format: 'markdown', template: 'Titles:\n{{issues.fields.title}}' })
    )
    const rows = [{ title: 'one *bold*\n- injected' }, { title: '<b>two</b> & [link](https://example.com)' }] as any
    expect(renderReport(selected, rows)).toBe(
      'Titles:\n- one \\*bold\\* \\- injected\n- \\<b\\>two\\<\\/b\\> \\& \\[link\\]\\(https\\:\\/\\/example\\.com\\)'
    )
    const markup = JSON.stringify(markdownToMarkup(renderReport(selected, rows)))
    expect(markup).not.toContain('"type":"link"')
    expect(markup).not.toContain('"type":"strong"')
    expect(markup).toContain('<b>two</b>')
    expect(renderReport(selected, [])).toBe('Titles:\n')
    expect(renderReport(selected, [{ title: null }, {}, { title: 0 }, { title: false }] as any)).toBe(
      'Titles:\n- 0\n- false'
    )
    expect(() => renderReport(selected, [{ title: {} }] as any)).toThrow('Field values must be scalar')
    expect(() => parseReportSource(JSON.stringify({ ...source, fields: ['constructor'] }))).toThrow('Invalid fields')
    expect(() => parseReportSource(JSON.stringify({ ...source, template: '{{issues.fields.title}}' }))).toThrow(
      'Invalid template placeholder'
    )
  })
  it('uses localized priority labels in pie charts', () => {
    const pie = parseReportSource(
      JSON.stringify({ ...source, format: 'mermaid', groupBy: 'priority', template: 'pie\n{{issues.groups}}' })
    )
    const rows = [{ priority: 1 }, { priority: 1 }, { priority: 2 }] as any
    expect(
      renderReport(
        pie,
        rows,
        new Map([
          ['1', 'High'],
          ['2', 'Low']
        ])
      )
    ).toBe('pie\n"#72;#105;#103;#104;" : 2\n"#76;#111;#119;" : 1')
    expect(() => renderReport(pie, rows)).toThrow('Invalid issue priority')
  })
  it('enforces the shared output budget across field substitutions', () => {
    const report = parseReportSource(
      JSON.stringify({
        ...source,
        format: 'markdown',
        fields: ['title'],
        template: '{{issues.fields.title}}{{issues.fields.title}}'
      })
    )
    expect(() => renderReport(report, [{ title: 'x'.repeat(600000) }] as any)).toThrow('Report exceeds output limit')
  })
  it('keeps all rows for counts, groups and unrestricted loops', () => {
    const rows = Array.from({ length: 1501 }, () => ({ priority: 1, title: 'x' })) as any
    const count = parseReportSource(
      JSON.stringify({
        ...source,
        fields: ['title'],
        template: '{{issues.count}} {% for item in issues %}{{item.title}}{% endfor %}'
      })
    )
    expect(renderReport(count, rows)).toBe('1501 ' + 'x'.repeat(1501))
    const limited = parseReportSource(
      JSON.stringify({
        ...source,
        fields: ['title'],
        template: '{% for item in issues limit:1200 %}{{item.title}}{% endfor %}'
      })
    )
    expect(renderReport(limited, rows)).toBe('x'.repeat(1200))
    const pie = parseReportSource(
      JSON.stringify({ ...source, format: 'mermaid', groupBy: 'priority', template: 'pie\n{{issues.groups}}' })
    )
    expect(renderReport(pie, rows, new Map([['1', 'Urgent']]))).toContain(': 1501')
  })
  it('generates typed quadrant points and priority bars from valid issue values', () => {
    const rows = [
      { title: 'A\nclick evil', priority: 1, estimation: 10 },
      { title: 'B', priority: 4, estimation: 20 },
      { title: 'B', priority: 4, estimation: 0 },
      { title: 'No priority', priority: 0, estimation: 1 },
      { title: 'No estimate', priority: 2 },
      { title: 'Invalid', priority: 2, estimation: -1 }
    ] as any
    const quadrant = parseReportSource(
      JSON.stringify({
        ...source,
        format: 'mermaid',
        fields: ['title', 'priority', 'estimation'],
        template: 'quadrantChart\nx-axis Low --> High\n{{issues.quadrant}}'
      })
    )
    const output = renderReport(quadrant, rows)
    expect(output).toContain(': [0.875, 0.5]')
    expect(output).toContain(': [0.125, 0.9]')
    expect(output).not.toContain(': [0.25, 0]')
    expect(output).not.toContain('click')
    expect(output.split('\n')).toHaveLength(4)
    expect(renderReport(quadrant, [])).toBe('quadrantChart\nx-axis Low --> High\n')
    const coincident = renderReport(quadrant, [
      { title: 'One', priority: 1, estimation: 10 },
      { title: 'Two', priority: 1, estimation: 10 }
    ] as any)
    expect(coincident.split('\n')).toHaveLength(3)
    expect(coincident).toContain('#40;#50;#41;: [0.875, 0.9]')
    const dense = renderReport(
      quadrant,
      Array.from({ length: 100 }, (_, index) => ({
        title: `Issue ${index}`,
        priority: 1,
        estimation: index + 1
      })) as any
    )
    const counts = [...dense.matchAll(/#40;((?:#\d+;)+)#41;: \[0.875, /g)].map((match) =>
      Number(match[1].replace(/#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code))))
    )
    expect(counts).toHaveLength(5)
    expect(counts.reduce((sum, count) => sum + count, 0)).toBe(100)
    const bars = parseReportSource(
      JSON.stringify({
        ...source,
        format: 'mermaid',
        fields: ['priority'],
        template: 'xychart-beta\n{{issues.priorityBars}}'
      })
    )
    const labels = new Map(['None', 'Urgent', 'High', 'Medium', 'Low'].map((label, index) => [String(index), label]))
    expect(renderReport(bars, rows, labels)).toContain('bar [1, 1, 2, 0, 2]')
    expect(renderReport(bars, [], labels)).toContain('y-axis 0 --> 1\nbar [0, 0, 0, 0, 0]')
    expect(() => renderReport(bars, rows)).toThrow('Missing issue priority labels')
    expect(() =>
      parseReportSource(
        JSON.stringify({ ...quadrant, fields: ['title'], template: 'quadrantChart\n{{issues.quadrant}}' })
      )
    ).toThrow('Invalid chart query fields')
    expect(() =>
      parseReportSource(
        JSON.stringify({ ...quadrant, template: 'quadrantChart\nclick a "https://example.com"\n{{issues.quadrant}}' })
      )
    ).toThrow('Mermaid supports pie charts')
    const multi = parseReportSource(
      JSON.stringify({
        ...quadrant,
        name: 'report',
        class: '',
        filter: [],
        fields: undefined,
        selectedQuery: 'first',
        queries: [
          { name: 'first', class: source.class, filter: [] },
          { name: 'renamed', class: source.class, filter: [], fields: ['title', 'priority', 'estimation'] }
        ],
        template: 'quadrantChart\n{{renamed.quadrant}}'
      })
    )
    expect(renderReport(multi, { first: [], renamed: rows })).toContain(': [0.875, 0.5]')
    expect(() =>
      parseReportSource(JSON.stringify({ ...multi, template: 'quadrantChart\n{{issues.quadrant}}' }))
    ).toThrow('Unknown query')
  })
  it('aggregates created issues and logged hours by local day', () => {
    const first = new Date(2026, 0, 2, 12).getTime()
    const second = new Date(2026, 0, 3, 12).getTime()
    const created = parseReportSource(
      JSON.stringify({
        ...source,
        format: 'mermaid',
        fields: ['createdOn'],
        template: 'xychart-beta\n{{issues.createdByDay}}'
      })
    )
    expect(
      parseReportSource(
        JSON.stringify({
          ...created,
          template: 'xychart-beta\ntitle "Issues created over time"\n{{issues.createdByDay}}'
        })
      ).template
    ).toContain('"Issues created over time"')
    expect(() =>
      parseReportSource(
        JSON.stringify({ ...created, template: 'xychart-beta\ntitle "x" click evil\n{{issues.createdByDay}}' })
      )
    ).toThrow('Mermaid supports')
    expect(renderReport(created, [{ createdOn: second }, { createdOn: first }, { createdOn: first }] as any)).toContain(
      'x-axis ["2026-01-02", "2026-01-03"]\ny-axis 0 --> 2\nline [2, 1]'
    )
    const time = parseReportSource(
      JSON.stringify({
        name: 'time',
        class: 'tracker:class:TimeSpendReport',
        filter: [],
        format: 'mermaid',
        fields: ['date', 'value'],
        template: 'xychart-beta\n{{time.hoursByDay}}'
      })
    )
    expect(
      renderReport(time, [
        { date: first, value: 1.5 },
        { date: first, value: 0.5 },
        { date: null, value: 10 }
      ] as any)
    ).toContain('y-axis 0 --> 2\nline [2]')
    expect(renderReport(time, [])).toBe('')
    expect(renderReport(time, [{ date: null, value: 1 }] as any)).toBe('')
    expect(renderReport(created, [])).toBe('')
    const fourth = new Date(2026, 0, 4, 8).getTime()
    expect(renderReport(created, [{ createdOn: first }, { createdOn: fourth }] as any)).toContain('line [1, 0, 1]')
    const nextMonth = new Date(2026, 1, 4).getTime()
    expect(renderReport(created, [{ createdOn: first }, { createdOn: nextMonth }] as any)).toContain(
      '"2025-12-29", "2026-01-05"'
    )
    const later = new Date(2027, 1, 3).getTime()
    expect(renderReport(created, [{ createdOn: first }, { createdOn: later }] as any)).toContain('"2026-01", "2026-02"')
    expect(renderReport(time, [{ date: first, value: 0.000001 }] as any)).toContain('line [0.000001]')
    expect(() => parseReportSource(JSON.stringify({ ...time, fields: ['date'] }))).toThrow('Invalid chart query fields')
    expect(() => parseReportSource(JSON.stringify({ ...time, class: source.class }))).toThrow(
      'Invalid chart query fields'
    )
    expect(() =>
      parseReportSource(JSON.stringify({ ...created, template: 'xychart-beta\nclick a evil\n{{issues.createdByDay}}' }))
    ).toThrow('Mermaid supports')
  })
  it('renders independent named queries and bounded loops with escaped fields', () => {
    const multi = {
      name: 'report',
      class: '',
      filter: [],
      queries: [
        { name: 'open', class: source.class, filter: [], fields: ['title'] },
        { name: 'closed', class: source.class, filter: [] }
      ],
      format: 'markdown',
      template:
        'Open: {{open.count}}, closed: {{closed.count}}\n{% for issue in open limit:2 %}- {{issue.title}}\n{% endfor %}'
    }
    const parsed = parseReportSource(JSON.stringify(multi))
    const rows = {
      open: [{ title: '*bold* {{closed.count}}' }, { title: 'second' }, { title: 'third' }] as any,
      closed: [{}] as any
    }
    expect(renderReport(parsed, rows)).toBe('Open: 3, closed: 1\n- \\*bold\\* \\{\\{closed\\.count\\}\\}\n- second\n')
    expect(renderReport(parsed, { open: [], closed: [] })).toBe('Open: 0, closed: 0\n')
    expect(() => renderReport(parsed, { open: [] })).toThrow('Missing query results')
    expect(() =>
      parseReportSource(
        JSON.stringify({ ...multi, template: '{% for issue in open %}{{issue.constructor}}{% endfor %}' })
      )
    ).toThrow('Invalid loop field')
    expect(() =>
      parseReportSource(JSON.stringify({ ...multi, template: '{% for issue in open limit:0 %}x{% endfor %}' }))
    ).toThrow('Invalid loop limit')
    expect(() => parseReportSource(JSON.stringify({ ...multi, template: '{{missing.count}}' }))).toThrow(
      'Unknown query'
    )
    expect(() =>
      parseReportSource(JSON.stringify({ ...multi, queries: [multi.queries[0], multi.queries[0]] }))
    ).toThrow('Duplicate query name')
    expect(() =>
      parseReportSource(
        JSON.stringify({ ...multi, template: '{% for x in open %}{% for y in open %}x{% endfor %}{% endfor %}' })
      )
    ).toThrow()
    expect(() => renderReport(parsed, { open: [{ title: {} }] as any, closed: [] })).toThrow(
      'Field values must be scalar'
    )
    const legacy = parseReportSource(JSON.stringify({ ...multi, template: '{{open.fields.title}}' }))
    expect(renderReport(legacy, { open: [{ title: 'one' }] as any, closed: [] })).toBe('- one')
    const pie = {
      ...multi,
      format: 'mermaid',
      queries: [{ ...multi.queries[0], groupBy: 'title' }, multi.queries[1]],
      selectedQuery: 'open',
      template: 'pie\n{{open.groups}}'
    }
    expect(
      renderReport(parseReportSource(JSON.stringify(pie)), { open: [{ title: 'one' }] as any, closed: [] })
    ).toContain('"#111;#110;#101;" : 1')
    expect(() =>
      parseReportSource(JSON.stringify({ ...pie, template: 'pie\nclick a "https://example.com"\n{{open.groups}}' }))
    ).toThrow('Mermaid supports pie charts')
    expect(() => parseReportSource(JSON.stringify({ ...pie, selectedQuery: 'closed' }))).toThrow(
      'Mermaid supports pie charts'
    )
    expect(() =>
      parseReportSource(JSON.stringify({ ...multi, template: '{% for issue in open %}{{issue.title}}' }))
    ).toThrow()
    expect(
      parseReportSource(JSON.stringify({ ...multi, template: '{% for issue in open %}' }), false).queries
    ).toHaveLength(2)
    const single = parseReportSource(
      JSON.stringify({
        ...source,
        fields: ['title'],
        format: 'markdown',
        template: '{{issues.count}}\n{% for issue in issues %}{{issue.title}}{% endfor %}'
      })
    )
    expect(renderReport(single, [{ title: 'one' }] as any)).toBe('1\none')
    expect(renderReport(single, { issues: [{ title: 'one' }] as any })).toBe('1\none')
    const twoLoops = parseReportSource(
      JSON.stringify({
        ...multi,
        template: '{% for issue in open %}{{issue.title}}{% endfor %}{% for issue in open %}{{issue.title}}{% endfor %}'
      })
    )
    expect(
      renderReport(twoLoops, { open: Array.from({ length: 501 }, () => ({ title: 'x' })) as any, closed: [] })
    ).toHaveLength(1002)
    expect(() => parseReportSource(JSON.stringify({ ...multi, template: '{% for x in open %}'.repeat(101) }))).toThrow(
      'Template exceeds 100 directives'
    )
  })
})
