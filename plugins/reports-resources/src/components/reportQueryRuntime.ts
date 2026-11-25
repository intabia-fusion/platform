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
import type { Doc, DocumentQuery } from '@hcengineering/core'
import { getResource } from '@hcengineering/platform'
import { createQuery, getClient, type LiveQuery } from '@hcengineering/presentation'
import view, { type ReportFilterSession } from '@hcengineering/view'
import { reportClasses } from './reportClasses'
import { getReportQueries, type ReportQuery, type ReportSource } from './reportSource'
import { createReportFlowRuntime } from './reportFlowRuntime'
import type { ReportFlowRow } from './reportFlow'

interface QueryState {
  live: LiveQuery
  session: ReportFilterSession | undefined
  generation: number
  key: string
  loading: boolean
  error: string
  rows: Doc[]
  flowRows: ReportFlowRow[]
  stopFlow?: () => void
}

export interface ReportQuerySnapshot {
  results: Record<string, Doc[]>
  flowResults: Record<string, ReportFlowRow[]>
  filterSessions: Record<string, ReportFilterSession>
  queryStates: Record<string, { loading: boolean, error: string, count: number }>
}

export function createReportQueryRuntime (onUpdate: (snapshot: ReportQuerySnapshot) => void): {
  run: (source: ReportSource | undefined) => void
  dispose: () => void
} {
  const client = getClient()
  const states = new Map<string, QueryState>()
  const sessionFactory = getResource(view.function.CreateReportFilterSession)
  let destroyed = false

  function notify (): void {
    onUpdate({
      results: Object.fromEntries(Array.from(states, ([name, state]) => [name, state.rows])),
      flowResults: Object.fromEntries(Array.from(states, ([name, state]) => [name, state.flowRows])),
      filterSessions: Object.fromEntries(
        Array.from(states).flatMap(([name, state]) => (state.session === undefined ? [] : [[name, state.session]]))
      ),
      queryStates: Object.fromEntries(
        Array.from(states, ([name, state]) => [
          name,
          { loading: state.loading, error: state.error, count: state.rows.length }
        ])
      )
    })
  }

  function reset (state: QueryState): void {
    state.generation++
    state.live.unsubscribe()
    state.stopFlow?.()
    state.stopFlow = undefined
    state.session?.clear()
    state.key = ''
  }

  function remove (name: string, state: QueryState): void {
    reset(state)
    state.session?.dispose()
    states.delete(name)
  }

  async function subscribe (
    name: string,
    query: ReportQuery,
    state: QueryState,
    fullRows: boolean,
    flow: boolean
  ): Promise<void> {
    state.generation++
    state.live.unsubscribe()
    state.stopFlow?.()
    state.stopFlow = undefined
    const current = state.generation
    const key = JSON.stringify([
      query.class,
      query.filter,
      query.groupBy,
      query.fields,
      fullRows,
      flow,
      query.timeZone,
      query.history
    ])
    state.key = key
    state.rows = []
    state.flowRows = []
    state.error = ''
    state.loading = query.class !== ''
    notify()
    if (query.class === '') {
      state.session?.clear()
      return
    }
    try {
      if (!reportClasses.includes(query.class)) throw new Error('Unsupported report class')
      const known = client.getHierarchy().getAllAttributes(query.class)
      const requested = [
        ...(Array.isArray(query.filter) ? [] : Object.keys(query.filter)),
        ...(query.fields ?? []),
        ...(query.groupBy !== undefined ? [query.groupBy] : [])
      ]
      if (requested.some((field) => !known.has(field))) throw new Error('Unknown field in report')
      const createSession = await sessionFactory
      if (destroyed || state.generation !== current) return
      state.session ??= createSession()
      notify()
      let reportQuery: DocumentQuery<Doc>
      const noProject = Array.isArray(query.filter)
        ? !query.filter.some((filter) => filter.key.key === 'space') ||
          query.filter.some((filter) => filter.key.key === 'space' && filter.value.length === 0)
        : query.filter.space === undefined || query.filter.space === ''
      if (flow && noProject) {
        state.session.clear()
        state.loading = false
        notify()
        return
      }
      if (Array.isArray(query.filter)) {
        reportQuery = await state.session.query(query.class, query.filter, () => {
          if (destroyed || states.get(name) !== state || state.key !== key) return
          void subscribe(name, query, state, fullRows, flow)
        })
      } else {
        state.session.clear()
        reportQuery = query.filter
      }
      if (destroyed || state.generation !== current) return
      if (flow) {
        const space: unknown = reportQuery.space
        const filter =
          space !== null && typeof space === 'object' && !Array.isArray(space)
            ? (space as Record<string, unknown>)
            : undefined
        const validList = (value: unknown): value is string[] =>
          Array.isArray(value) && value.every((item) => typeof item === 'string' && item !== '')
        const scoped =
          (typeof space === 'string' && space !== '') ||
          (filter !== undefined &&
            Object.keys(filter).every((key) => key === '$in' || key === '$nin') &&
            (filter.$in === undefined || validList(filter.$in)) &&
            (filter.$nin === undefined || validList(filter.$nin)) &&
            (validList(filter.$in) || (validList(filter.$nin) && filter.$nin.length > 0)))
        if (!scoped) throw new Error('Historical charts require a project')
      }
      const previewFields =
        query.class === reportClasses[0]
          ? ['title', ...(flow || query.history === true ? ['status', 'createdOn', 'modifiedOn'] : [])]
          : ['description', 'value']
      const projection = {
        _id: 1 as const,
        ...Object.fromEntries(
          [...previewFields, ...(query.fields ?? []), ...(query.groupBy !== undefined ? [query.groupBy] : [])].map(
            (field) => [field, 1 as const]
          )
        )
      }
      const options = fullRows ? {} : { projection }
      await client.findAll(query.class, reportQuery, options)
      if (destroyed || state.generation !== current) return
      const flowRuntime =
        flow || (query.history === true && query.class === reportClasses[0])
          ? createReportFlowRuntime(
              query.timeZone ?? 'UTC',
              (rows, enriched) => {
                if (destroyed || state.generation !== current) return
                state.loading = false
                state.flowRows = rows
                if (query.history === true) state.rows = enriched
                notify()
              },
              (error) => {
                if (destroyed || state.generation !== current) return
                state.loading = false
                state.error = error
                notify()
              },
              flow,
              query.history === true
            )
          : undefined
      state.stopFlow = () => flowRuntime?.dispose()
      state.live.query(
        query.class,
        reportQuery,
        (rows) => {
          if (destroyed || state.generation !== current) return
          if (flowRuntime !== undefined) {
            state.rows = rows
            flowRuntime.setIssues(rows)
            return
          }
          state.loading = false
          state.rows = rows
          notify()
        },
        options
      )
    } catch (err) {
      if (destroyed || state.generation !== current) return
      state.loading = false
      state.error = err instanceof Error ? err.message : String(err)
      notify()
    }
  }

  function run (source: ReportSource | undefined): void {
    const queries = source === undefined ? [] : getReportQueries(source)
    const names = new Set(queries.map((query) => query.name))
    for (const [name, state] of states) {
      if (!names.has(name)) remove(name, state)
    }
    const selectedName = source?.selectedQuery ?? queries[0]?.name
    for (const query of queries) {
      let state = states.get(query.name)
      if (state === undefined) {
        state = {
          live: createQuery(true),
          session: undefined,
          generation: 0,
          key: '',
          loading: false,
          error: '',
          rows: [],
          flowRows: []
        }
        states.set(query.name, state)
      }
      const fullRows =
        query.name === selectedName && (source?.format === 'issue-table' || source?.format === 'issue-list')
      const flow =
        source !== undefined &&
        new RegExp(`\\{\\{\\s*${query.name}\\.(?:openByMonth|closedByMonth)\\s*\\}\\}`).test(source.template)
      const key = JSON.stringify([
        query.class,
        query.filter,
        query.groupBy,
        query.fields,
        fullRows,
        flow,
        query.timeZone,
        query.history
      ])
      if (state.key !== key) void subscribe(query.name, query, state, fullRows, flow)
    }
    notify()
  }

  return {
    run,
    dispose: () => {
      destroyed = true
      for (const [name, state] of states) remove(name, state)
    }
  }
}
