// Copyright © 2026 Intabia Fusion.
// Copyright © 2026 Aleksandr Smorogov.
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

import type { TimeSpendReport } from '@hcengineering/tracker'
import { indexTimeReports, sumTimeReports } from '../components/issues/timereport/reportIndex'

const report = (employee: string | null, date: number | null, value: number): TimeSpendReport => {
  const data: Pick<TimeSpendReport, 'employee' | 'date' | 'value'> = {
    employee: employee as TimeSpendReport['employee'],
    date,
    value
  }
  return data as TimeSpendReport
}

describe('indexTimeReports', () => {
  it('preserves order and separates reports by employee and local calendar day', () => {
    const day = new Date(2026, 0, 10).getTime()
    const nextDay = new Date(2026, 0, 11).getTime()
    const reports = [
      report('a', day + 5000, 2),
      report('b', day, 3),
      report('a', day, 1),
      report('a', nextDay, 4),
      report(null, day, 5),
      report('a', null, 9),
      report('a', NaN, 10)
    ]
    const index = indexTimeReports(reports)

    expect(index.get(reports[0].employee)?.get(day)).toEqual([reports[0], reports[2]])
    expect(index.get(reports[0].employee)?.get(nextDay)).toEqual([reports[3]])
    expect(index.get(reports[1].employee)?.get(day)).toEqual([reports[1]])
    expect(index.get(null)?.get(day)).toEqual([reports[4]])
  })

  it('matches the original filter across local days, including daylight saving transitions', () => {
    const days = [new Date(2026, 2, 29), new Date(2026, 9, 25)]
    const reports = days.flatMap((day) => [
      report('a', day.getTime(), 1),
      report('a', new Date(day).setHours(23, 59, 59, 999), 2),
      report(null, day.getTime(), 3),
      report('a', new Date(day).setDate(day.getDate() + 1), 4)
    ])
    const index = indexTimeReports(reports)
    for (const day of days) {
      const from = day.getTime()
      const to = new Date(day).setHours(23, 59, 59, 999)
      for (const person of [reports[0].employee, null]) {
        expect(index.get(person)?.get(from) ?? []).toEqual(
          reports.filter((it) => it.employee === person && it.date != null && from <= it.date && it.date <= to)
        )
      }
    }
  })

  it('matches the original period sum and ignores reports outside the requested range', () => {
    const from = new Date(2026, 2, 28).getTime()
    const to = new Date(2026, 2, 30).setHours(23, 59, 59, 999)
    const reports = [
      report('a', to + 1, 100),
      report('a', to, 1.25),
      report('a', new Date(2026, 2, 29, 12).getTime(), 2.5),
      report('a', from, 0.25),
      report('b', from, 100),
      report(null, from, 3),
      report('a', from - 1, 100),
      report('a', null, 100),
      report('a', NaN, 100)
    ]
    const index = indexTimeReports(reports)
    for (const person of [reports[0].employee, reports[4].employee, null]) {
      const expected = reports
        .filter((it) => it.employee === person && it.date != null && from <= it.date && it.date <= to)
        .reduce((a, b) => a + b.value, 0)
      expect(sumTimeReports(index.get(person), from, to)).toBe(expected)
    }
    expect(sumTimeReports(index.get(reports[0].employee), from, to)).toBe(4)
    expect(sumTimeReports(index.get(reports[0].employee), from + 1, to - 1)).toBe(2.5)
    expect(sumTimeReports(undefined, from, to)).toBe(0)
    expect(sumTimeReports(index.get(reports[0].employee), to, from)).toBe(0)
  })

  it('does not reuse data when reports change', () => {
    expect(indexTimeReports([report(null, 0, 1)]).size).toBe(1)
    expect(indexTimeReports([]).size).toBe(0)
  })
})
