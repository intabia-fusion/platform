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
import { getReportQueries, type ReportSource } from './reportSource'

export const REPORT_SNAPSHOT_MAX_BYTES = 5 * 1024 * 1024

export interface ReportSnapshot {
  version: 1
  asOf: number
  timeZone: string
  queries: Array<{ name: string, class: string, fields: string[] }>
  results: Record<string, Doc[]>
}

export function createReportSnapshot (
  source: ReportSource,
  results: Record<string, Doc[]>,
  context: { asOf: number, timeZone: string }
): ReportSnapshot {
  if (
    getReportQueries(source).some((query) => query.history === true) ||
    /\.\s*(?:openByMonth|closedByMonth)\s*\}\}/.test(source.template)
  ) throw new Error('Historical reports cannot be frozen because their history is not a selected query field')
  const queries = getReportQueries(source).map((query) => ({
    name: query.name,
    class: query.class,
    fields: [...(query.fields ?? [])].sort()
  }))
  const snapshot = {
    version: 1 as const,
    ...context,
    queries,
    results: Object.fromEntries(queries.map((query) => {
      if (!Array.isArray(results[query.name])) throw new Error('Missing query results')
      return [query.name, results[query.name].map((row) => Object.fromEntries(query.fields.flatMap((field) => {
        const value = (row as unknown as Record<string, unknown>)[field]
        return value === undefined ? [] : [[field, value]]
      })))]
    }))
  }
  return parseReportSnapshot(JSON.stringify(snapshot), source)
}

export function parseReportSnapshot (json: string, source: ReportSource): ReportSnapshot {
  if (new TextEncoder().encode(json).length > REPORT_SNAPSHOT_MAX_BYTES) throw new Error('Report snapshot exceeds size limit')
  const value: unknown = JSON.parse(json)
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid report snapshot')
  const data = value as Record<string, unknown>
  if (
    Object.keys(data).sort().join(',') !== 'asOf,queries,results,timeZone,version' ||
    data.version !== 1 || typeof data.asOf !== 'number' || !Number.isFinite(data.asOf) ||
    !Number.isFinite(new Date(data.asOf).getTime()) || typeof data.timeZone !== 'string'
  ) throw new Error('Invalid report snapshot')
  try {
    new Intl.DateTimeFormat('en', { timeZone: data.timeZone }).resolvedOptions()
  } catch {
    throw new Error('Invalid report snapshot time zone')
  }
  const expected = getReportQueries(source).map((query) => ({
    name: query.name, class: query.class, fields: [...(query.fields ?? [])].sort()
  }))
  if (!Array.isArray(data.queries) || data.queries.length !== expected.length) throw new Error('Report snapshot does not match queries')
  const entries = data.results
  if (
    entries === null || typeof entries !== 'object' || Array.isArray(entries) ||
    Object.keys(entries).sort().join(',') !== expected.map((query) => query.name).sort().join(',')
  ) throw new Error('Invalid report snapshot results')
  for (const query of expected) {
    const matches = data.queries.filter((item: unknown) => item !== null && typeof item === 'object' && (item as Record<string, unknown>).name === query.name)
    const item = matches[0] as Record<string, unknown> | undefined
    if (
      matches.length !== 1 || item === undefined || Array.isArray(item) ||
      Object.keys(item).sort().join(',') !== 'class,fields,name' ||
      item.class !== query.class || !Array.isArray(item.fields) ||
      item.fields.some((field: unknown) => typeof field !== 'string') ||
      new Set(item.fields).size !== item.fields.length || item.fields.length !== query.fields.length ||
      query.fields.some((field) => !(item.fields as unknown[]).includes(field))
    ) throw new Error('Report snapshot does not match queries')
    const rows = (entries as Record<string, unknown>)[query.name]
    if (!Array.isArray(rows)) throw new Error('Invalid report snapshot results')
    for (const row of rows) {
      if (row === null || typeof row !== 'object' || Array.isArray(row)) throw new Error('Invalid report snapshot row')
      if (Object.keys(row).some((field) => !(item.fields as string[]).includes(field))) throw new Error('Invalid report snapshot field')
    }
  }
  return value as ReportSnapshot
}
