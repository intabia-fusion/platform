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

import type { RecurringRule } from '@hcengineering/calendar'
import type { SetPosRules } from './types'

export function sortRecurrenceWeekdays (days: string[], firstDay: number): string[] {
  const weekdays = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']
  return [...days].sort((a, b) => {
    const aIndex = weekdays.indexOf(a.slice(-2))
    const bIndex = weekdays.indexOf(b.slice(-2))
    return ((aIndex - firstDay + 7) % 7) - ((bIndex - firstDay + 7) % 7)
  })
}

export function updateRecurrenceSelectors (
  rule: RecurringRule,
  selectors: {
    isByMonthDay: boolean
    byMonthDay: number[]
    isYearBySetPos: boolean
    byMonth: number[]
    selectedWeekdays: string[]
    setPos: SetPosRules
  }
): void {
  delete rule.byDay
  delete rule.byMonthDay
  delete rule.byMonth
  delete rule.bySetPos
  if (rule.freq === 'WEEKLY') rule.byDay = selectors.selectedWeekdays
  if (rule.freq === 'MONTHLY' && selectors.isByMonthDay) rule.byMonthDay = selectors.byMonthDay
  if (rule.freq === 'YEARLY') rule.byMonth = selectors.byMonth
  if ((rule.freq === 'MONTHLY' && !selectors.isByMonthDay) || (rule.freq === 'YEARLY' && selectors.isYearBySetPos)) {
    rule.bySetPos = selectors.setPos.bySetPos
    rule.byDay = selectors.setPos.byDay
  }
}
