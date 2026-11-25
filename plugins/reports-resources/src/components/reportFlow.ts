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
import type { Doc, Status } from '@hcengineering/core'
import type { DocUpdateMessage } from '@hcengineering/activity'
import type { ReportQuery } from './reportSource'

export interface ReportFlowRow {
  month: string
  open: number
  closed: number
}
interface FlowIssue extends Doc {
  status: string
  createdOn: number
  modifiedOn: number
}

export function reportTransformData (queries: ReportQuery[], results: Record<string, Doc[]>): Record<string, unknown[]> {
  return Object.fromEntries(
    queries.map((query) => {
      const fields = [
        '_id',
        ...(query.fields ?? []),
        ...(query.history === true ? ['status', 'createdOn', 'modifiedOn', 'statusCategory', 'statusHistory'] : [])
      ]
      const rows = (results[query.name] ?? []).map((row) => {
        const data = row as unknown as Record<string, unknown>
        return Object.fromEntries(fields.flatMap((field) => (data[field] === undefined ? [] : [[field, data[field]]])))
      })
      return [query.name, rows]
    })
  )
}

export function reportFlow (
  issues: Doc[],
  messages: DocUpdateMessage[],
  statuses: Status[],
  timeZone: string,
  now = Date.now()
): ReportFlowRow[] {
  const formatter = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit' })
  const month = (time: number): string => formatter.format(new Date(time))
  const categories = new Map<string, string | undefined>(statuses.map((status) => [status._id, status.category]))
  const category = (status: string): string | undefined => {
    const value = categories.get(status)
    if (value === undefined) return undefined
    if (value === 'task:statusCategory:Won') return 'won'
    if (value === 'task:statusCategory:Lost') return 'lost'
    return 'open'
  }
  const histories = new Map<string, Array<{ time: number, status: string }>>()
  for (const message of messages) {
    const data = message
    const status = data.attributeUpdates?.set?.[0]
    if (
      data.attributeUpdates?.attrClass !== 'tracker:class:IssueStatus' ||
      typeof status !== 'string' ||
      data.modifiedOn > now
    ) {
      continue
    }
    const history = histories.get(data.attachedTo) ?? []
    history.push({ time: data.modifiedOn, status })
    histories.set(data.attachedTo, history)
  }
  if (issues.length === 0) return []
  let first = now
  for (const issue of issues) first = Math.min(first, (issue as FlowIssue).createdOn)
  const start = month(first)
  const end = month(now)
  const totals = new Map<string, { month: string, open: number, closed: number }>()
  let [year, index] = start.split('-').map(Number)
  while (`${year}-${String(index).padStart(2, '0')}` <= end) {
    const key = `${year}-${String(index).padStart(2, '0')}`
    totals.set(key, { month: key, open: 0, closed: 0 })
    if (++index === 13) {
      year++
      index = 1
    }
  }
  for (const issue of issues) {
    const data = issue as FlowIssue
    const timeline: Array<{ month: string, state: string }> = []
    const closedMonths = new Set<string>()
    let state = 'open'
    let hasClosed = false
    for (const event of (histories.get(issue._id) ?? []).sort((a, b) => a.time - b.time)) {
      const next = category(event.status)
      if (next === undefined) {
        state = 'unknown'
        continue
      }
      if (state !== 'won' && state !== 'unknown' && next === 'won') closedMonths.add(month(event.time))
      if (next !== 'open') hasClosed = true
      state = next
      timeline.push({ month: month(event.time), state })
    }
    const current = category(data.status)
    if (current === undefined) throw new Error('Unknown current issue status')
    if (current !== 'open' && !hasClosed) timeline.push({ month: month(data.modifiedOn), state: current })
    if (state !== current && !(current !== 'open' && !hasClosed)) timeline.push({ month: end, state: current })
    for (const key of closedMonths) {
      const row = totals.get(key)
      if (row !== undefined) row.closed++
    }
    state = 'open'
    let event = 0
    const created = month(data.createdOn)
    for (const [key, row] of totals) {
      if (key < created) continue
      while (event < timeline.length && timeline[event].month <= key) state = timeline[event++].state
      if (state === 'open') row.open++
    }
  }
  return Array.from(totals.values())
}
