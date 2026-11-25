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
import { runReportTransformRuntime as runReportTransform } from '../components/reportTransformRuntime'
import { reportTransformData } from '../components/reportFlow'
import type { Doc } from '@hcengineering/core'
import type { ReportQuery } from '../components/reportSource'

const context = { asOf: Date.UTC(2026, 0, 31, 18), timeZone: 'Asia/Novosibirsk' }

describe('report transform', () => {
  it('rejects invalid nested input after projection', async () => {
    const queries = [{ name: 'issues', fields: ['value'] }] as ReportQuery[]
    const rows = [{ _id: 'a', value: { nested: NaN } }] as unknown as Doc[]
    await expect(
      runReportTransform('function transform() { return 1 }', reportTransformData(queries, { issues: rows }), context)
    ).rejects.toThrow('Input must contain only JSON values')
  })
  it('transforms JSON and uses the selected time zone', async () => {
    expect(
      await runReportTransform(
        'function transform(data, context) { return { total: data.items.reduce((a, b) => a + b, 0), month: context.month(context.asOf), zone: context.timeZone } }',
        { items: [2, 3] },
        context
      )
    ).toEqual({ total: 5, month: '2026-02', zone: 'Asia/Novosibirsk' })
  })

  it('handles ten thousand rows without truncation', async () => {
    const rows = Array.from({ length: 10000 }, (_, i) => ({
      _id: `tracker:class:TimeSpendReport:${String(i).padStart(36, '0')}`,
      date: context.asOf + i,
      employee: `contact:class:Employee:${String(i).padStart(36, '0')}`,
      value: 8
    }))
    expect(JSON.stringify(rows).length).toBeGreaterThan(1048576)
    const output = await runReportTransform(
      'function transform(data, context) { return data.rows.map(row => context.month(row.date)) }',
      { rows },
      context
    )
    expect(output).toHaveLength(10000)
    expect((output as string[])[9999]).toBe('2026-02')
  })

  it('isolates the host and removes nondeterministic globals', async () => {
    expect(
      await runReportTransform(
        'function transform() { return [typeof process, typeof require, typeof fetch, typeof Date, typeof Math.random] }',
        {},
        context
      )
    ).toEqual(['undefined', 'undefined', 'undefined', 'undefined', 'undefined'])
  })

  it('interrupts infinite loops and rejects non-JSON results', async () => {
    await expect(runReportTransform('function transform() { while (true) {} }', {}, context)).rejects.toThrow()
    await expect(
      runReportTransform('function transform() { return { value: undefined } }', {}, context)
    ).rejects.toThrow()
    await expect(runReportTransform('function transform() { return NaN }', {}, context)).rejects.toThrow()
  })

  it('rejects async, oversized and invalid input or output', async () => {
    await expect(runReportTransform('async function transform() { return 1 }', {}, context)).rejects.toThrow(
      'Async results'
    )
    await expect(
      runReportTransform('function transform() { return "x".repeat(1048577) }', {}, context)
    ).rejects.toThrow('output limit')
    await expect(runReportTransform('function transform() { return 1 }', { bad: undefined }, context)).rejects.toThrow(
      'JSON'
    )
    await expect(runReportTransform('function transform() { return [1n] }', {}, context)).rejects.toThrow('JSON')
  })

  it('limits hostile thrown values and memory allocation', async () => {
    await expect(runReportTransform('function transform() { throw null }', {}, context)).rejects.toThrow()
    await expect(runReportTransform('function transform() { throw "bad" }', {}, context)).rejects.toThrow('bad')
    await expect(
      runReportTransform(
        'function transform() { throw new Proxy({}, { getOwnPropertyDescriptor() { while (true) {} } }) }',
        {},
        context
      )
    ).rejects.toThrow()
    await expect(
      runReportTransform('function transform() { return "x".repeat(100000000) }', {}, context)
    ).rejects.toThrow()
  })

  it('includes the script line in errors', async () => {
    await expect(
      runReportTransform('function transform() {\n  throw new Error("bad")\n}', {}, context)
    ).rejects.toThrow(/transform\.js:2/)
  })
})
