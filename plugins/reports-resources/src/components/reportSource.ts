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
import type { Class, Doc, DocumentQuery, Ref } from '@hcengineering/core'
import type { Filter } from '@hcengineering/view'
import type { ReportFlowRow } from './reportFlow'

const loopPattern = String.raw`\{%\s*for\s+([A-Za-z][A-Za-z0-9_]{0,31})\s+in\s+([A-Za-z][A-Za-z0-9_]{0,31})(?:\s+limit:(\d+))?\s*%\}([\s\S]*?)\{%\s*endfor\s*%\}`
const countPattern = String.raw`\{\{\s*([A-Za-z][A-Za-z0-9_]{0,31})\.(count|groups|quadrant|priorityBars|hoursByDay|createdByDay|hoursByMonth|peopleByMonth|openByMonth|closedByMonth)\s*\}\}`
const fieldsPattern = String.raw`\{\{([A-Za-z][A-Za-z0-9_]{0,31})\.fields\.([A-Za-z_][A-Za-z0-9_]*)\}\}`
const loopFieldPattern = String.raw`\{\{\s*([A-Za-z][A-Za-z0-9_]{0,31})\.([A-Za-z_][A-Za-z0-9_]*)\s*\}\}`

export interface ReportQuery {
  name: string
  class: Ref<Class<Doc>> | ''
  filter: DocumentQuery<Doc> | Filter[]
  groupBy?: string
  fields?: string[]
  timeZone?: string
  history?: boolean
}

export interface ReportSource extends ReportQuery {
  template: string
  transform?: string
  format?: 'text' | 'markdown' | 'mermaid' | 'table' | 'issue-table' | 'issue-list'
  queries?: ReportQuery[]
  selectedQuery?: string
}

export function getReportQueries (source: ReportSource): ReportQuery[] {
  return source.queries ?? [source]
}

function validateQuery (data: Record<string, unknown>): void {
  if (typeof data.name !== 'string' || !/^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(data.name)) throw new Error('Invalid name')
  if (
    typeof data.class !== 'string' ||
    (data.class !== '' && !/^[A-Za-z0-9_-]+:class:[A-Za-z0-9_-]+$/.test(data.class))
  ) {
    throw new Error('Invalid class')
  }
  if (data.filter === null || typeof data.filter !== 'object') throw new Error('Invalid filter')
  if (Array.isArray(data.filter)) {
    for (const filter of data.filter) {
      if (
        filter === null ||
        typeof filter !== 'object' ||
        Array.isArray(filter) ||
        filter.key === null ||
        typeof filter.key !== 'object' ||
        typeof filter.key.key !== 'string' ||
        typeof filter.key._class !== 'string' ||
        typeof filter.mode !== 'string' ||
        !Array.isArray(filter.value) ||
        !Array.isArray(filter.modes) ||
        typeof filter.index !== 'number'
      ) {
        throw new Error('Invalid filter')
      }
    }
  } else {
    for (const [key, value] of Object.entries(data.filter)) {
      const invalidKey =
        ['__proto__', 'constructor', 'prototype'].includes(key) || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)
      const invalidValue = value !== null && !['string', 'number', 'boolean'].includes(typeof value)
      if (invalidKey || invalidValue) throw new Error('Filter accepts scalar equality only')
    }
  }
  if (
    data.groupBy !== undefined &&
    (typeof data.groupBy !== 'string' ||
      !/^[A-Za-z_][A-Za-z0-9_]*$/.test(data.groupBy) ||
      ['__proto__', 'constructor', 'prototype'].includes(data.groupBy))
  ) {
    throw new Error('Invalid groupBy')
  }
  if (
    data.fields !== undefined &&
    (!Array.isArray(data.fields) ||
      data.fields.some(
        (field) =>
          typeof field !== 'string' ||
          !/^[A-Za-z_][A-Za-z0-9_]*$/.test(field) ||
          ['__proto__', 'constructor', 'prototype'].includes(field)
      ) ||
      new Set(data.fields).size !== data.fields.length)
  ) {
    throw new Error('Invalid fields')
  }
  if (data.history !== undefined && typeof data.history !== 'boolean') throw new Error('Invalid history')
  if (data.history === true && data.class !== 'tracker:class:Issue') throw new Error('History requires issues')
  if (data.timeZone !== undefined) {
    if (typeof data.timeZone !== 'string') throw new Error('Invalid time zone')
    try {
      Intl.DateTimeFormat('en', { timeZone: data.timeZone })
    } catch {
      throw new Error('Invalid time zone')
    }
  }
}

export function parseReportSource (source: string, validateTemplate = true): ReportSource {
  if (source.length > 65536) throw new Error('Source exceeds 65536 characters')
  const value: unknown = JSON.parse(source)
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected an object')
  const data = value as Record<string, unknown>
  if (
    Object.keys(data).some(
      (key) =>
        ![
          'name',
          'class',
          'filter',
          'template',
          'format',
          'groupBy',
          'fields',
          'timeZone',
          'queries',
          'selectedQuery',
          'history',
          'transform'
        ].includes(key)
    )
  ) {
    throw new Error('Unknown property')
  }
  validateQuery(data)
  if (data.transform !== undefined && typeof data.transform !== 'string') throw new Error('Invalid transform')
  if (
    data.transform !== undefined &&
    data.format !== undefined &&
    !['text', 'markdown', 'mermaid'].includes(data.format as string)
  ) {
    throw new Error('Transform requires a text format')
  }
  if (typeof data.template !== 'string') throw new Error('Invalid template')
  if (data.template.length > 8192) throw new Error('Template exceeds 8192 characters')
  if ((data.template.match(/\{%/g) ?? []).length > 100) throw new Error('Template exceeds 100 directives')
  if (
    data.format !== undefined &&
    !['text', 'markdown', 'mermaid', 'table', 'issue-table', 'issue-list'].includes(data.format as string)
  ) {
    throw new Error('Invalid format')
  }
  if (data.queries !== undefined && (!Array.isArray(data.queries) || data.queries.length > 20)) {
    throw new Error('Invalid queries')
  }
  const queries: ReportQuery[] =
    data.queries === undefined ? [data as unknown as ReportQuery] : (data.queries as ReportQuery[])
  if (data.queries !== undefined) {
    for (const query of queries) {
      if (
        query === null ||
        typeof query !== 'object' ||
        Array.isArray(query) ||
        Object.keys(query).some(
          (key) => !['name', 'class', 'filter', 'fields', 'groupBy', 'timeZone', 'history'].includes(key)
        )
      ) {
        throw new Error('Invalid query')
      }
      validateQuery(query as unknown as Record<string, unknown>)
    }
  }
  if (new Set(queries.map((query) => query.name)).size !== queries.length) throw new Error('Duplicate query name')
  if (
    data.selectedQuery !== undefined &&
    (typeof data.selectedQuery !== 'string' || !queries.some((query) => query.name === data.selectedQuery))
  ) {
    throw new Error('Invalid selected query')
  }
  if (!validateTemplate) return data as unknown as ReportSource
  if (data.transform !== undefined) {
    let remaining = data.template.replace(
      /\{%\s*for\s+([A-Za-z][A-Za-z0-9_]{0,31})\s+in\s+result((?:\.[A-Za-z_][A-Za-z0-9_]*|\.\d+)+)\s*%\}([\s\S]*?)\{%\s*endfor\s*%\}/g,
      (_, variable: string, _path: string, body: string) => {
        if (variable === 'result') throw new Error('Invalid loop variable')
        const rest = body.replace(
          /\{\{\s*([A-Za-z][A-Za-z0-9_]{0,31})((?:\.[A-Za-z_][A-Za-z0-9_]*|\.\d+)*)(?:\s*\|\s*json)?\s*\}\}/g,
          (token: string, name: string) => {
            if (name !== variable && name !== 'result') throw new Error('Invalid loop field')
            return ''
          }
        )
        if (/\{\{|\}\}|\{%|%\}/.test(rest)) throw new Error('Invalid loop body')
        return ''
      }
    )
    remaining = remaining.replace(/\{\{\s*result(?:\.[A-Za-z_][A-Za-z0-9_]*|\.\d+)*(?:\s*\|\s*json)?\s*\}\}/g, '')
    if (/\{\{|\}\}|\{%|%\}/.test(remaining)) throw new Error('Invalid result placeholder')
    return data as unknown as ReportSource
  }
  if (
    data.queries !== undefined ||
    data.template.includes('{%') ||
    data.template.includes('%}') ||
    /\.(quadrant|priorityBars|hoursByDay|createdByDay|hoursByMonth|peopleByMonth|openByMonth|closedByMonth)\s*\}\}/.test(
      data.template
    )
  ) {
    let remaining = data.template.replace(
      new RegExp(loopPattern, 'g'),
      (_, item: string, name: string, limit: string | undefined, body: string) => {
        const query = queries.find((query) => query.name === name)
        if (query === undefined) throw new Error('Unknown query')
        if (limit !== undefined && (!Number.isSafeInteger(Number(limit)) || Number(limit) < 1)) {
          throw new Error('Invalid loop limit')
        }
        const rest = body.replace(new RegExp(loopFieldPattern, 'g'), (token, variable: string, field: string) => {
          if (variable !== item || !(query.fields ?? []).includes(field)) throw new Error('Invalid loop field')
          return ''
        })
        if (/\{\{|\}\}|\{%|%\}/.test(rest)) throw new Error('Invalid loop body')
        return ''
      }
    )
    remaining = remaining.replace(new RegExp(countPattern, 'g'), (_, name: string, property: string) => {
      const query = queries.find((query) => query.name === name)
      if (query === undefined) throw new Error('Unknown query')
      if (property === 'groups' && (query.groupBy === undefined || data.format !== 'mermaid')) {
        throw new Error('Grouping requires groupBy')
      }
      if (property === 'quadrant' || property === 'priorityBars') {
        const required = property === 'quadrant' ? ['title', 'priority', 'estimation'] : ['priority']
        if (
          data.format !== 'mermaid' ||
          query.class !== 'tracker:class:Issue' ||
          required.some((field) => !(query.fields ?? []).includes(field))
        ) {
          throw new Error('Invalid chart query fields')
        }
      }
      if (property === 'hoursByDay' || property === 'createdByDay') {
        const isTime = property === 'hoursByDay'
        const required = isTime ? ['date', 'value'] : ['createdOn']
        const cls = isTime ? 'tracker:class:TimeSpendReport' : 'tracker:class:Issue'
        if (
          data.format !== 'mermaid' ||
          query.class !== cls ||
          required.some((field) => !(query.fields ?? []).includes(field))
        ) {
          throw new Error('Invalid chart query fields')
        }
      }
      if (['hoursByMonth', 'peopleByMonth', 'openByMonth', 'closedByMonth'].includes(property)) {
        const isTime = property === 'hoursByMonth' || property === 'peopleByMonth'
        const cls = isTime ? 'tracker:class:TimeSpendReport' : 'tracker:class:Issue'
        const required =
          property === 'hoursByMonth' ? ['date', 'value'] : property === 'peopleByMonth' ? ['date', 'employee'] : []
        if (
          data.format !== 'mermaid' ||
          query.class !== cls ||
          query.timeZone === undefined ||
          required.some((field) => !(query.fields ?? []).includes(field))
        ) {
          throw new Error('Invalid chart query fields')
        }
      }
      return ''
    })
    remaining = remaining.replace(new RegExp(fieldsPattern, 'g'), (_, name: string, field: string) => {
      const query = queries.find((query) => query.name === name)
      if (query === undefined || !(query.fields ?? []).includes(field)) throw new Error('Invalid template placeholder')
      return ''
    })
    if (/\{\{|\}\}|\{%|%\}/.test(remaining)) throw new Error('Invalid template placeholder')
    if (data.format === 'mermaid' && /\{\{|\{%/.test(data.template)) {
      const selected = queries.find((query) => query.name === data.selectedQuery) ?? queries[0]
      const lines = data.template
        .trim()
        .split(/\r?\n/)
        .map((line) => line.trim())
      const token = lines.at(-1)
      const isPie =
        selected?.groupBy !== undefined &&
        lines[0] === 'pie' &&
        token === `{{${selected.name}.groups}}` &&
        lines.length <= 3 &&
        (lines.length !== 3 || /^title [\p{L}\p{N} .,!?():_-]+$/u.test(lines[1]))
      const isQuadrant =
        lines[0] === 'quadrantChart' &&
        /^\{\{[A-Za-z][A-Za-z0-9_]{0,31}\.quadrant\}\}$/.test(token ?? '') &&
        lines.length <= 9 &&
        lines
          .slice(1, -1)
          .every((line) => /^(?:title|x-axis|y-axis|quadrant-[1-4]) [\p{L}\p{N} .,!?():_>-]+$/u.test(line))
      const isBars =
        lines[0] === 'xychart-beta' &&
        /^\{\{\s*[A-Za-z][A-Za-z0-9_]{0,31}\.(?:priorityBars|hoursByDay|createdByDay|hoursByMonth|peopleByMonth|openByMonth|closedByMonth)\s*\}\}$/.test(
          token ?? ''
        ) &&
        lines.length <= 3 &&
        (lines.length !== 3 || /^title (?:[\p{L}\p{N} .,!?():_-]+|"[\p{L}\p{N} .,!?():_-]+")$/u.test(lines[1]))
      if (!isPie && !isQuadrant && !isBars) throw new Error('Mermaid supports pie charts and valid typed charts only')
    }
    return data as unknown as ReportSource
  }
  if (data.groupBy !== undefined && (data.format !== 'mermaid' || !/^\s*pie(?:\s|$)/.test(data.template))) {
    throw new Error('Grouping requires a Mermaid pie chart')
  }
  const name = data.name as string
  const placeholder = '{{' + name + '.count}}'
  const groups = '{{' + name + '.groups}}'
  if (data.template.includes(groups) && data.groupBy === undefined) throw new Error('Grouping requires groupBy')
  if (
    data.format === 'mermaid' &&
    (data.groupBy !== undefined || data.template.includes('{{') || data.template.includes('}}'))
  ) {
    const lines = data.template
      .trim()
      .split(/\r?\n/)
      .map((line) => line.trim())
    if (
      data.groupBy === undefined ||
      lines[0] !== 'pie' ||
      lines.at(-1) !== groups ||
      lines.length > 3 ||
      (lines.length === 3 && !/^title [\p{L}\p{N} .,!?():_-]+$/u.test(lines[1]))
    ) {
      throw new Error('Mermaid supports pie charts with a title and groups only')
    }
  }
  let remaining = data.template.replaceAll(placeholder, '').replaceAll(groups, '')
  for (const field of (data.fields as string[] | undefined) ?? []) {
    remaining = remaining.replaceAll('{{' + name + '.fields.' + field + '}}', '')
  }
  if (remaining.includes('{{') || remaining.includes('}}')) throw new Error('Invalid template placeholder')
  return data as unknown as ReportSource
}

export function renderReport (
  source: ReportSource,
  rows: number | Doc[] | Record<string, Doc[]>,
  labels?: ReadonlyMap<string, string>,
  flowResults: Record<string, ReportFlowRow[]> = {},
  asOf = Date.now()
): string {
  if (Array.isArray(rows)) {
    return renderReport(source, { [source.name]: rows }, labels, flowResults, asOf)
  }
  if (!Array.isArray(rows) && typeof rows === 'object') {
    const queries = getReportQueries(source)
    let size = 0
    const parts: string[] = []
    function append (value: string): void {
      size += value.length
      if (size > 1048576) throw new Error('Report exceeds output limit')
      parts.push(value)
    }
    function appendField (value: unknown): void {
      if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') {
        throw new Error('Field values must be scalar')
      }
      const text = String(value)
      let chunk = ''
      let newline = false
      for (const char of text) {
        if (char === '\r' || char === '\n') {
          if (newline) continue
          newline = true
          chunk += ' '
        } else {
          newline = false
          chunk +=
            source.format === 'markdown' && /[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/.test(char) ? '\\' + char : char
        }
        if (size + chunk.length > 1048576) throw new Error('Report exceeds output limit')
        if (chunk.length >= 4096) {
          append(chunk)
          chunk = ''
        }
      }
      if (chunk.length > 0) append(chunk)
    }
    const matcher = new RegExp(`${loopPattern}|${countPattern}|${fieldsPattern}`, 'g')
    let end = 0
    let match: RegExpExecArray | null
    while ((match = matcher.exec(source.template)) !== null) {
      const [, item, loopName, limit, body, countName, property, fieldsName, field] = match
      append(source.template.slice(end, match.index))
      end = matcher.lastIndex
      const name = loopName ?? countName ?? fieldsName
      if (name === undefined) throw new Error('Invalid template placeholder')
      const query = queries.find((query) => query.name === name)
      if (query === undefined || !Object.hasOwn(rows, name) || !Array.isArray(rows[name])) {
        throw new Error('Missing query results')
      }
      if (countName !== undefined) {
        if (property === 'count') {
          append(String(rows[name].length))
          continue
        }
        if (['hoursByMonth', 'peopleByMonth', 'openByMonth', 'closedByMonth'].includes(property ?? '')) {
          const time = property === 'hoursByMonth' || property === 'peopleByMonth'
          const totals = new Map<string, number>()
          const employees = new Map<string, Set<string>>()
          const formatter = new Intl.DateTimeFormat('en-CA', {
            timeZone: query.timeZone,
            year: 'numeric',
            month: '2-digit'
          })
          const monthOf = (date: Date): string => {
            const parts = formatter.formatToParts(date)
            return `${parts.find((part) => part.type === 'year')?.value}-${parts.find((part) => part.type === 'month')?.value}`
          }
          const now = asOf
          for (const row of time ? rows[name] : (flowResults[name] ?? [])) {
            const data = row as unknown as Record<string, unknown>
            if (!time) {
              const value = property === 'openByMonth' ? data.open : data.closed
              if (
                typeof data.month === 'string' &&
                /^\d{4}-(0[1-9]|1[0-2])$/.test(data.month) &&
                typeof value === 'number' &&
                Number.isFinite(value)
              ) {
                totals.set(data.month, value)
              }
              continue
            }
            if (typeof data.date !== 'number' || !Number.isFinite(new Date(data.date).getTime()) || data.date > now) {
              continue
            }
            const month = monthOf(new Date(data.date))
            if (!totals.has(month)) totals.set(month, 0)
            if (property === 'hoursByMonth' && typeof data.value === 'number' && Number.isFinite(data.value)) {
              totals.set(month, (totals.get(month) ?? 0) + data.value)
            }
            if (property === 'peopleByMonth' && typeof data.employee === 'string' && data.employee !== '') {
              const people = employees.get(month) ?? new Set<string>()
              people.add(data.employee)
              employees.set(month, people)
              totals.set(month, people.size)
            }
          }
          const months = [...totals.keys()].sort()
          if (months.length === 0) return ''
          if (time && monthOf(new Date(now)) > months[months.length - 1]) months.push(monthOf(new Date(now)))
          const [year, month] = months[0].split('-').map(Number)
          const date = new Date(Date.UTC(year, month - 1, 1))
          const keys: string[] = []
          const values: number[] = []
          while (date.toISOString().slice(0, 7) <= months[months.length - 1]) {
            const key = date.toISOString().slice(0, 7)
            keys.push(key)
            values.push(Number((totals.get(key) ?? 0).toFixed(6)))
            if (keys.length * 12 > 1048576) throw new Error('Report exceeds output limit')
            date.setUTCMonth(date.getUTCMonth() + 1)
          }
          if (values.some((value) => !Number.isFinite(value) || Math.abs(value) >= 1e21)) {
            throw new Error('Invalid chart value')
          }
          const min = Math.min(0, ...values)
          const max = Math.max(1, ...values)
          append(
            `x-axis [${keys.map((key) => `"${key}"`).join(', ')}]\ny-axis ${min} --> ${max}\n${property === 'openByMonth' ? 'line' : 'bar'} [${values.join(', ')}]`
          )
          continue
        }
        if (property === 'quadrant') {
          let maximum = 0
          const points: Array<{ title: string, priority: number, estimation: number }> = []
          for (const row of rows[name]) {
            const issue = row as unknown as Record<string, unknown>
            if (
              typeof issue.title !== 'string' ||
              issue.title.trim() === '' ||
              typeof issue.priority !== 'number' ||
              !Number.isInteger(issue.priority) ||
              issue.priority < 1 ||
              issue.priority > 4 ||
              typeof issue.estimation !== 'number' ||
              !Number.isFinite(issue.estimation) ||
              issue.estimation <= 0
            ) {
              continue
            }
            maximum = Math.max(maximum, issue.estimation)
            points.push({ title: issue.title, priority: issue.priority, estimation: issue.estimation })
          }
          const grouped = new Map<string, { x: number, y: number, count: number }>()
          for (const issue of points) {
            const x = (4.5 - issue.priority) / 4
            const bucket = Math.min(4, Math.floor((issue.estimation / maximum) * 5))
            const y = (bucket + 0.5) / 5
            const key = `${x},${y}`
            const group = grouped.get(key)
            if (group === undefined) grouped.set(key, { x, y, count: 1 })
            else group.count++
          }
          let first = true
          for (const group of grouped.values()) {
            if (!first) append('\n')
            first = false
            const title = `(${group.count})`
            for (const char of title) append(`#${char.codePointAt(0) as number};`)
            append(`: [${group.x}, ${group.y}]`)
          }
          continue
        }
        if (property === 'hoursByDay' || property === 'createdByDay') {
          const entries: Array<{ date: Date, amount: number }> = []
          for (const row of rows[name]) {
            const data = row as unknown as Record<string, unknown>
            const timestamp = property === 'hoursByDay' ? data.date : data.createdOn
            const amount = property === 'hoursByDay' ? data.value : 1
            if (
              typeof timestamp !== 'number' ||
              !Number.isFinite(timestamp) ||
              typeof amount !== 'number' ||
              !Number.isFinite(amount)
            ) {
              continue
            }
            const date = new Date(timestamp)
            if (!Number.isFinite(date.getTime())) continue
            entries.push({ date, amount })
          }
          if (entries.length === 0) return ''
          entries.sort((a, b) => a.date.getTime() - b.date.getTime())
          const span = entries.length === 0 ? 0 : entries[entries.length - 1].date.getTime() - entries[0].date.getTime()
          const unit = span > 365 * 86400000 ? 'month' : span > 31 * 86400000 ? 'week' : 'day'
          const totals = new Map<string, number>()
          for (const entry of entries) {
            const date = new Date(entry.date.getFullYear(), entry.date.getMonth(), entry.date.getDate(), 12)
            if (unit === 'month') date.setDate(1)
            if (unit === 'week') date.setDate(date.getDate() - ((date.getDay() + 6) % 7))
            const key = [
              date.getFullYear(),
              String(date.getMonth() + 1).padStart(2, '0'),
              String(date.getDate()).padStart(2, '0')
            ].join('-')
            totals.set(key, (totals.get(key) ?? 0) + entry.amount)
          }
          const days: string[] = []
          const values: number[] = []
          if (entries.length > 0) {
            const first = entries[0].date
            const date = new Date(first.getFullYear(), first.getMonth(), first.getDate(), 12)
            if (unit === 'month') date.setDate(1)
            if (unit === 'week') date.setDate(date.getDate() - ((date.getDay() + 6) % 7))
            const last = entries[entries.length - 1].date
            const end = new Date(last.getFullYear(), last.getMonth(), last.getDate(), 12).getTime()
            while (date.getTime() <= end) {
              const key = [
                date.getFullYear(),
                String(date.getMonth() + 1).padStart(2, '0'),
                String(date.getDate()).padStart(2, '0')
              ].join('-')
              days.push(unit === 'month' ? key.slice(0, 7) : key)
              values.push(Number((totals.get(key) ?? 0).toFixed(6)))
              if (days.length * 12 > 1048576) throw new Error('Report exceeds output limit')
              if (unit === 'month') date.setMonth(date.getMonth() + 1)
              else date.setDate(date.getDate() + (unit === 'week' ? 7 : 1))
            }
          }
          if (values.some((value) => !Number.isFinite(value) || Math.abs(value) >= 1e21)) {
            throw new Error('Invalid chart value')
          }
          const minimum = values.reduce((min, value) => Math.min(min, value), 0)
          const maximum = values.reduce((max, value) => Math.max(max, value), 1)
          const numbers = values.map((value) => value.toFixed(6).replace(/\.?0+$/, ''))
          append(
            `x-axis [${days.length === 0 ? '""' : days.map((day) => `"${day}"`).join(', ')}]\ny-axis ${minimum.toFixed(6).replace(/\.?0+$/, '')} --> ${maximum.toFixed(6).replace(/\.?0+$/, '')}\nline [${numbers.length === 0 ? '0' : numbers.join(', ')}]`
          )
          continue
        }
        if (property === 'priorityBars') {
          const counts = [0, 0, 0, 0, 0]
          for (const row of rows[name]) {
            const priority = (row as unknown as Record<string, unknown>).priority
            if (typeof priority === 'number' && Number.isInteger(priority) && priority >= 0 && priority <= 4) {
              counts[priority]++
            }
          }
          append('x-axis [')
          for (let priority = 0; priority < counts.length; priority++) {
            const label = labels?.get(String(priority))
            if (label === undefined) throw new Error('Missing issue priority labels')
            append(priority === 0 ? '"' : ', "')
            for (const char of label) append(`#${char.codePointAt(0) as number};`)
            append('"')
          }
          append(`]\ny-axis 0 --> ${Math.max(1, ...counts)}\nbar [${counts.join(', ')}]`)
          continue
        }
        if (query.groupBy === undefined) throw new Error('Grouping requires groupBy')
        const groups = new Map<string, number>()
        for (const row of rows[name]) {
          const value = (row as unknown as Record<string, unknown>)[query.groupBy]
          if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') {
            throw new Error('Group values must be scalar')
          }
          const key = String(value)
          const translated = labels?.get(key)
          if (query.class === 'tracker:class:Issue' && query.groupBy === 'priority' && translated === undefined) {
            throw new Error('Invalid issue priority')
          }
          const label = translated ?? key
          groups.set(label, (groups.get(label) ?? 0) + 1)
        }
        let first = true
        for (const [label, count] of groups) {
          append(first ? '"' : '\n"')
          first = false
          for (const char of label) append(`#${char.codePointAt(0) as number};`)
          append(`" : ${count}`)
        }
        continue
      }
      if (fieldsName !== undefined) {
        if (field === undefined || !(query.fields ?? []).includes(field)) {
          throw new Error('Invalid template placeholder')
        }
        let first = true
        for (const row of rows[name]) {
          const value = (row as unknown as Record<string, unknown>)[field]
          if (value === undefined || value === null) continue
          if (!first) append('\n')
          first = false
          if (source.format === 'markdown') append('- ')
          appendField(value)
        }
        continue
      }
      if (item === undefined || body === undefined) throw new Error('Invalid loop')
      const selected = limit === undefined ? rows[name] : rows[name].slice(0, Number(limit))
      for (const row of selected) {
        const fields = new RegExp(loopFieldPattern, 'g')
        let fieldEnd = 0
        let entry: RegExpExecArray | null
        while ((entry = fields.exec(body)) !== null) {
          const [, variable, field] = entry
          append(body.slice(fieldEnd, entry.index))
          fieldEnd = fields.lastIndex
          if (variable !== item || !(query.fields ?? []).includes(field)) throw new Error('Invalid loop field')
          const value = (row as unknown as Record<string, unknown>)[field]
          if (value !== undefined && value !== null) appendField(value)
        }
        append(body.slice(fieldEnd))
      }
    }
    append(source.template.slice(end))
    return parts.join('')
  }
  const count = typeof rows === 'number' ? rows : rows.length
  let result = source.template.replaceAll('{{' + source.name + '.count}}', String(count))
  result = result.replace(
    /\{\{([A-Za-z][A-Za-z0-9_]{0,31})\.fields\.([A-Za-z_][A-Za-z0-9_]*)\}\}/g,
    (placeholder, name: string, field: string) => {
      if (name !== source.name || !(source.fields ?? []).includes(field)) return placeholder
      if (typeof rows === 'number') throw new Error('Fields require result rows')
      const values = rows
        .flatMap((row) => {
          const value = (row as unknown as Record<string, unknown>)[field]
          if (value === undefined || value === null) return []
          if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') {
            throw new Error('Field values must be scalar')
          }
          const text = String(value).replace(/[\r\n]+/g, ' ')
          return [
            source.format === 'markdown' ? '- ' + text.replace(/[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/g, '\\$&') : text
          ]
        })
        .join('\n')
      return values
    }
  )
  if (source.groupBy !== undefined) {
    if (typeof rows === 'number') throw new Error('Grouping requires result rows')
    const groups = new Map<string, number>()
    for (const row of rows) {
      const value = (row as unknown as Record<string, unknown>)[source.groupBy]
      if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') {
        throw new Error('Group values must be scalar')
      }
      const key = String(value)
      const translated = labels?.get(key)
      if (source.class === 'tracker:class:Issue' && source.groupBy === 'priority' && translated === undefined) {
        throw new Error('Invalid issue priority')
      }
      const label = translated ?? key
      groups.set(label, (groups.get(label) ?? 0) + 1)
    }
    const lines = Array.from(groups, ([label, count]) => {
      const escaped = Array.from(label, (char) => `#${char.codePointAt(0) as number};`).join('')
      return `"${escaped}" : ${count}`
    }).join('\n')
    result = result.replaceAll('{{' + source.name + '.groups}}', lines)
  }
  return result
}
