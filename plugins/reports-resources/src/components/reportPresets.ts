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
import view from '@hcengineering/view'
import { translate } from '@hcengineering/platform'
import reports from '@hcengineering/reports'
import { parseReportSource, type ReportSource } from './reportSource'

export function previousMonthIssues (now: Date = new Date()): ReportSource {
  const start = new Date(now.getFullYear(), now.getMonth() - 1, 1)
  const end = new Date(now.getFullYear(), now.getMonth(), 0)
  const cls = 'tracker:class:Issue'
  const filter = {
    key: { _class: cls, key: 'createdOn' },
    mode: view.filter.FilterDateBetween,
    modes: [view.filter.FilterDateBetween],
    value: [start.getTime(), end.getTime()],
    index: 1
  }
  return parseReportSource(
    JSON.stringify({
      name: 'issues',
      class: cls,
      filter: [filter],
      format: 'issue-table',
      template: '',
      fields: ['title', 'priority']
    })
  )
}

export type ReportPreset =
  | 'counter'
  | 'markdown'
  | 'pie'
  | 'table'
  | 'previous'
  | 'quadrant'
  | 'priorityBars'
  | 'hoursByDay'
  | 'createdByDay'
  | 'reopened'
  | 'participants'
  | 'openByMonth'

export const reportPresets: Array<{ id: ReportPreset, label: typeof reports.string.ReportPreset }> = [
  { id: 'counter', label: reports.string.ReportPresetCounter },
  { id: 'markdown', label: reports.string.ReportPresetMarkdown },
  { id: 'pie', label: reports.string.ReportPresetPie },
  { id: 'quadrant', label: reports.string.ReportPresetQuadrant },
  { id: 'priorityBars', label: reports.string.ReportPresetPriorityBars },
  { id: 'hoursByDay', label: reports.string.ReportPresetHoursByDay },
  { id: 'createdByDay', label: reports.string.ReportPresetCreatedByDay },
  { id: 'reopened', label: reports.string.ReportPresetReopened },
  { id: 'openByMonth', label: reports.string.ReportPresetOpenByMonth },
  { id: 'participants', label: reports.string.ReportPresetParticipants },
  { id: 'table', label: reports.string.ReportPresetTable },
  { id: 'previous', label: reports.string.ReportPresetPreviousMonth }
]

export async function createReportPreset (preset: ReportPreset): Promise<ReportSource> {
  if (preset === 'previous') return previousMonthIssues()
  const base: ReportSource = {
    name: 'issues',
    class: 'tracker:class:Issue' as ReportSource['class'],
    filter: [],
    template: ''
  }
  if (preset === 'openByMonth') {
    const title = await translate(reports.string.ReportPresetOpenByMonth, {})
    return {
      ...base,
      history: true,
      timeZone: 'UTC',
      format: 'mermaid',
      template: `xychart-beta\ntitle "${title}"\nx-axis {{ result.months | json }}\ny-axis 0 --> {{ result.max | json }}\nline {{ result.values | json }}`,
      transform: `function transform(data, context) {
  if (data.issues.length === 0) return { months: [], values: [], max: 1 };
  const end = context.month(context.asOf);
  let first = context.asOf;
  for (const issue of data.issues) first = Math.min(first, issue.createdOn);
  let [year, month] = context.month(first).split('-').map(Number);
  const months = [];
  while (year + '-' + String(month).padStart(2, '0') <= end) {
    months.push(year + '-' + String(month).padStart(2, '0'));
    if (++month === 13) { year++; month = 1; }
  }
  const values = months.map(() => 0);
  const stateOf = category => category == null ? undefined :
    category === 'task:statusCategory:Won' ? 'won' :
    category === 'task:statusCategory:Lost' ? 'lost' : 'open';
  for (const issue of data.issues) {
    let state = 'open';
    let hasClosed = false;
    const timeline = [];
    for (const event of issue.statusHistory) {
      if (event.time > context.asOf) continue;
      const next = stateOf(event.category);
      if (next === undefined) { state = 'unknown'; continue; }
      if (next !== 'open') hasClosed = true;
      state = next;
      timeline.push({ month: context.month(event.time), state });
    }
    const current = stateOf(issue.statusCategory);
    if (current === undefined) throw new Error('Unknown current issue status');
    if (current !== 'open' && !hasClosed) timeline.push({ month: context.month(issue.modifiedOn), state: current });
    else if (state !== current) timeline.push({ month: end, state: current });
    state = 'open';
    let event = 0;
    const created = context.month(issue.createdOn);
    for (let i = 0; i < months.length; i++) {
      if (months[i] < created) continue;
      while (event < timeline.length && timeline[event].month <= months[i]) state = timeline[event++].state;
      if (state === 'open') values[i]++;
    }
  }
  return { months, values, max: values.reduce((max, value) => Math.max(max, value), 1) };
}`
    }
  }
  if (preset === 'reopened' || preset === 'participants') {
    const reopened = preset === 'reopened'
    const title = await translate(
      reopened ? reports.string.ReportPresetReopened : reports.string.ReportPresetParticipants,
      {}
    )
    const script = reopened
      ? `function transform(data, context) {
  const counts = {};
  for (const issue of data.issues) {
    let closed = false;
    const months = new Set();
    for (const event of issue.statusHistory) {
      if (!event.category || event.time > context.asOf) continue;
      const nextClosed = event.category === 'task:statusCategory:Won' || event.category === 'task:statusCategory:Lost';
      if (closed && !nextClosed) months.add(context.month(event.time));
      closed = nextClosed;
    }
    for (const month of months) counts[month] = (counts[month] || 0) + 1;
  }
  const months = Object.keys(counts).sort();
  const values = months.map(month => counts[month]);
  return { months, values, max: Math.max(1, ...values) };
}`
      : `function transform(data, context) {
  const people = {};
  for (const entry of data.time) {
    if (typeof entry.date !== 'number' || entry.date > context.asOf || !entry.employee) continue;
    const month = context.month(entry.date);
    (people[month] ||= {})[entry.employee] = true;
  }
  const months = Object.keys(people).sort();
  const values = months.map(month => Object.keys(people[month]).length);
  return { months, values, max: Math.max(1, ...values) };
}`
    return {
      ...base,
      name: reopened ? 'issues' : 'time',
      class: reopened ? base.class : ('tracker:class:TimeSpendReport' as ReportSource['class']),
      history: reopened || undefined,
      fields: reopened ? [] : ['date', 'employee'],
      format: 'mermaid',
      template: `xychart-beta\ntitle "${title}"\nx-axis {{ result.months | json }}\ny-axis 0 --> {{ result.max | json }}\nbar {{ result.values | json }}`,
      transform: script
    }
  }
  if (preset === 'quadrant') {
    const [title, xLow, xHigh, yLow, yHigh] = await Promise.all(
      [
        reports.string.ReportQuadrantTitle,
        reports.string.ReportQuadrantXLow,
        reports.string.ReportQuadrantXHigh,
        reports.string.ReportQuadrantYLow,
        reports.string.ReportQuadrantYHigh
      ].map(async (label) => await translate(label, {}))
    )
    return {
      ...base,
      format: 'mermaid',
      fields: ['title', 'priority', 'estimation'],
      template: `quadrantChart\ntitle ${title}\nx-axis ${xLow} --> ${xHigh}\ny-axis ${yLow} --> ${yHigh}\n{{issues.quadrant}}`
    }
  }
  if (preset === 'hoursByDay' || preset === 'createdByDay') {
    const title = await translate(
      preset === 'hoursByDay' ? reports.string.ReportPresetHoursByDay : reports.string.ReportPresetCreatedByDay,
      {}
    )
    return preset === 'hoursByDay'
      ? {
          name: 'time',
          class: 'tracker:class:TimeSpendReport' as ReportSource['class'],
          filter: [],
          format: 'mermaid',
          fields: ['date', 'value'],
          template: `xychart-beta\ntitle "${title}"\n{{time.hoursByDay}}`
        }
      : {
          ...base,
          format: 'mermaid',
          fields: ['createdOn'],
          template: `xychart-beta\ntitle "${title}"\n{{issues.createdByDay}}`
        }
  }
  if (preset === 'priorityBars') {
    return {
      ...base,
      format: 'mermaid',
      fields: ['priority'],
      template: `xychart-beta\ntitle "${await translate(reports.string.ReportPriorityChartTitle, {})}"\n{{issues.priorityBars}}`
    }
  }
  if (preset === 'counter') {
    return {
      ...base,
      format: 'markdown',
      template: `${await translate(reports.string.ReportPresetCounterTitle, {})}: {{issues.count}}`
    }
  }
  if (preset === 'markdown') {
    return {
      ...base,
      format: 'markdown',
      fields: ['title'],
      template: `# ${await translate(reports.string.ReportPresetSummaryTitle, {})}\n\n{{issues.count}}\n\n{% for issue in issues limit:3 %}\n- {{issue.title}}\n{% endfor %}`
    }
  }
  if (preset === 'pie') {
    return {
      ...base,
      format: 'mermaid',
      groupBy: 'priority',
      fields: ['priority'],
      template: `pie\ntitle ${await translate(reports.string.ReportPresetPieTitle, {})}\n{{issues.groups}}`
    }
  }
  return { ...base, format: 'issue-table', fields: ['title', 'priority'] }
}

export function applyReportPreset (source: ReportSource, preset: ReportSource): ReportSource {
  const queries = source.queries ?? [source]
  const preferred =
    queries.find((query) => query.name === source.selectedQuery && query.class === preset.class) ??
    queries.find((query) => query.class === preset.class) ??
    queries.find((query) => query.class === '')
  const extraFilter = Array.isArray(preset.filter) ? preset.filter : []
  const canMerge = preferred !== undefined && (extraFilter.length === 0 || Array.isArray(preferred.filter))
  let target = canMerge ? preferred : undefined
  if (target === undefined) {
    let name = preset.name
    let suffix = 2
    while (queries.some((query) => query.name === name)) name = `${preset.name}${suffix++}`
    target = { name, class: preset.class, filter: [] }
  }
  const filter =
    extraFilter.length === 0 ? target.filter : [...(Array.isArray(target.filter) ? target.filter : []), ...extraFilter]
  const updated = {
    name: target.name,
    class: preset.class,
    filter,
    fields: Array.from(new Set([...(target.fields ?? []), ...(preset.fields ?? [])])),
    groupBy: preset.groupBy,
    timeZone: target.timeZone ?? preset.timeZone,
    history: preset.history
  }
  const template = preset.template
    .replaceAll(`{{${preset.name}.`, `{{${updated.name}.`)
    .replaceAll(` in ${preset.name} `, ` in ${updated.name} `)
  const transform = preset.transform?.replaceAll(`data.${preset.name}`, `data.${updated.name}`)
  if (source.queries === undefined && canMerge) {
    return { ...source, ...updated, format: preset.format, template, transform }
  }
  const next = queries.map(({ name, class: cls, filter, fields, groupBy, timeZone, history }) => ({
    name,
    class: cls,
    filter,
    fields,
    groupBy,
    timeZone,
    history
  }))
  const index = queries.indexOf(target)
  if (index < 0) next.push(updated)
  else next[index] = updated
  return {
    ...source,
    name: 'report',
    class: '',
    filter: [],
    fields: undefined,
    groupBy: undefined,
    history: undefined,
    queries: next,
    selectedQuery: updated.name,
    format: preset.format,
    template,
    transform
  }
}
