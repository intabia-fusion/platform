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

import type { Person } from '@hcengineering/contact'
import type { Ref } from '@hcengineering/core'
import type { TimeSpendReport } from '@hcengineering/tracker'

type ReportDays = Map<number, TimeSpendReport[]>

export function indexTimeReports (reports: TimeSpendReport[]): Map<Ref<Person> | null, ReportDays> {
  const index = new Map<Ref<Person> | null, ReportDays>()
  for (const report of reports) {
    if (report.date == null) continue
    const day = new Date(report.date).setHours(0, 0, 0, 0)
    if (!Number.isFinite(day)) continue
    let employee = index.get(report.employee)
    if (employee === undefined) {
      employee = new Map()
      index.set(report.employee, employee)
    }
    let daily = employee.get(day)
    if (daily === undefined) {
      daily = []
      employee.set(day, daily)
    }
    daily.push(report)
  }
  return index
}

export function sumTimeReports (days: ReportDays | undefined, from: number, to: number): number {
  if (days === undefined || from > to) return 0
  const firstDay = new Date(from).setHours(0, 0, 0, 0)
  let day = new Date(to).setHours(0, 0, 0, 0)
  let total = 0
  // Visit calendar days in descending order, like the sorted source reports.
  while (day >= firstDay) {
    for (const report of days.get(day) ?? []) {
      if (report.date != null && from <= report.date && report.date <= to) {
        total += report.value
      }
    }
    // The previous local day may not be exactly 24 hours earlier.
    day = new Date(day - 1).setHours(0, 0, 0, 0)
  }
  return total
}
