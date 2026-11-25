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
import { reportTransformData, type ReportFlowRow } from './reportFlow'
import { runReportTransform } from './reportTransform'
import { reportClasses } from './reportClasses'
import { getReportQueries, renderReport, type ReportQuery, type ReportSource } from './reportSource'

export async function reportPreview (
  source: ReportSource,
  results: Record<string, Doc[]>,
  queryStates: Record<string, { loading: boolean, error: string }>,
  priorityLabels: ReadonlyMap<string, string> | undefined,
  flowResults: Record<string, ReportFlowRow[]> = {},
  context: { asOf: number, timeZone: string } = {
    asOf: Date.now(),
    timeZone:
      getReportQueries(source).find((query) => query.name === source.selectedQuery)?.timeZone ??
      getReportQueries(source)[0]?.timeZone ??
      source.timeZone ??
      Intl.DateTimeFormat().resolvedOptions().timeZone
  },
  signal?: AbortSignal
): Promise<{
  loading: boolean
  error: string
  value: string
  empty: boolean
  query: ReportQuery | undefined
  rows: Doc[]
}> {
  const queries = getReportQueries(source)
  const query = queries.find((item) => item.name === source.selectedQuery) ?? queries[0]
  const rows = query === undefined ? [] : (results[query.name] ?? [])
  const failed = Object.entries(queryStates).find(([, state]) => state.error !== '')
  if (failed !== undefined) {
    return { loading: false, error: `${failed[0]}: ${failed[1].error}`, value: '', empty: false, query, rows }
  }
  const loading =
    Object.values(queryStates).some((state) => state.loading) ||
    (priorityLabels === undefined &&
      queries.some(
        (item) =>
          item.class === reportClasses[0] && (item.groupBy === 'priority' || source.template.includes('.priorityBars'))
      ))
  if (loading) return { loading: true, error: '', value: '', empty: false, query, rows }
  try {
    let value: string
    if (source.transform !== undefined) {
      const transformed = await runReportTransform(
        source.transform,
        reportTransformData(queries, results),
        context,
        signal
      )
      const parts: string[] = []
      let size = 0
      function append (text: string): void {
        size += text.length
        if (size > 1048576) throw new Error('Report exceeds output limit')
        parts.push(text)
      }
      function resolve (root: unknown, path: string): unknown {
        let item = root
        for (const key of path.split('.').filter(Boolean)) {
          if (
            ['__proto__', 'prototype', 'constructor'].includes(key) ||
            item === null ||
            typeof item !== 'object' ||
            !Object.hasOwn(item, key)
          ) {
            throw new Error('Invalid result path')
          }
          item = (item as Record<string, unknown>)[key]
        }
        return item
      }
      function renderFields (template: string, variable?: string, row?: unknown): void {
        const pattern =
          /\{\{\s*([A-Za-z][A-Za-z0-9_]{0,31})((?:\.[A-Za-z_][A-Za-z0-9_]*|\.\d+)*)(\s*\|\s*json)?\s*\}\}/g
        let end = 0
        let match: RegExpExecArray | null
        while ((match = pattern.exec(template)) !== null) {
          append(template.slice(end, match.index))
          end = pattern.lastIndex
          const item = resolve(match[1] === 'result' ? transformed : match[1] === variable ? row : undefined, match[2])
          if (match[3] !== undefined) {
            const encoded = JSON.stringify(item)
            if (encoded === undefined) throw new Error('Invalid result value')
            if (source.format === 'mermaid' && /[<>;{}%]|\\["\\nrt]/.test(encoded)) {
              throw new Error('Unsafe Mermaid value')
            }
            append(
              source.format === 'markdown' ? encoded.replace(/[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/g, '\\$&') : encoded
            )
            continue
          }
          if (typeof item !== 'string' && typeof item !== 'number' && typeof item !== 'boolean') {
            throw new Error('Result value must be scalar')
          }
          if (source.format === 'mermaid' && typeof item === 'string' && !/^[\p{L}\p{N} _.,:()-]*$/u.test(item)) {
            throw new Error('Unsafe Mermaid value')
          }
          const text = String(item)
          append(
            source.format === 'markdown'
              ? text.replace(/[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/g, '\\$&').replace(/[\r\n]+/g, ' ')
              : text
          )
        }
        append(template.slice(end))
      }
      const loops =
        /\{%\s*for\s+([A-Za-z][A-Za-z0-9_]{0,31})\s+in\s+result((?:\.[A-Za-z_][A-Za-z0-9_]*|\.\d+)+)\s*%\}([\s\S]*?)\{%\s*endfor\s*%\}/g
      let end = 0
      let loop: RegExpExecArray | null
      while ((loop = loops.exec(source.template)) !== null) {
        renderFields(source.template.slice(end, loop.index))
        end = loops.lastIndex
        const items = resolve(transformed, loop[2])
        if (!Array.isArray(items)) throw new Error('Result loop requires an array')
        if (items.length > 10000) throw new Error('Result loop exceeds 10000 items')
        for (const item of items) renderFields(loop[3], loop[1], item)
      }
      renderFields(source.template.slice(end))
      value = parts.join('')
      if (
        source.format === 'mermaid' &&
        (!/^(?:xychart-beta|pie|quadrantChart)(?:\s|$)/.test(value.trim()) ||
          /%%|(?:^|\n)\s*(?:click|linkStyle|classDef|style|---)\b|<[^>]*>|https?:|data:/i.test(value))
      ) {
        throw new Error('Unsafe Mermaid output')
      }
      if (source.format === 'markdown' && /<[^>]*>|!\s*\[|\]\(\s*(?:javascript|data|vbscript):/i.test(value)) {
        throw new Error('Unsafe Markdown output')
      }
    } else {
      value = renderReport(source, results, priorityLabels, flowResults, context.asOf)
    }
    const emptySeries =
      source.format === 'mermaid' &&
      ((value === '' &&
        /\.(hoursByDay|createdByDay|hoursByMonth|peopleByMonth|openByMonth|closedByMonth)\s*\}\}/.test(
          source.template
        )) ||
        (source.transform !== undefined && /(?:^|\n)\s*(?:bar|line)\s*\[\s*\]/.test(value)))
    const emptyPie =
      source.format === 'mermaid' &&
      source.template.trimStart().startsWith('pie') &&
      query?.groupBy !== undefined &&
      rows.length === 0
    return { loading: false, error: '', value, empty: emptyPie || emptySeries, query, rows }
  } catch (error) {
    return {
      loading: false,
      error: error instanceof Error ? error.message : String(error),
      value: '',
      empty: false,
      query,
      rows
    }
  }
}
