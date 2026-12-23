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
import { sortRecurrenceWeekdays, updateRecurrenceSelectors } from '../recurrenceSelectors'

it('orders recurrence weekdays from the configured first day', () => {
  expect(sortRecurrenceWeekdays(['FR', 'MO', 'SU', 'WE'], 1)).toEqual(['MO', 'WE', 'FR', 'SU'])
  expect(sortRecurrenceWeekdays(['FR', 'MO', 'SU', 'WE'], 0)).toEqual(['SU', 'MO', 'WE', 'FR'])
})

it('replaces incompatible selectors while preserving other recurrence fields', () => {
  const rule: RecurringRule = { freq: 'MONTHLY', byMonthDay: [12], byHour: [9], wkst: 'MO' }
  const selectors = {
    isByMonthDay: false,
    byMonthDay: [12],
    isYearBySetPos: true,
    byMonth: [4],
    selectedWeekdays: ['TU'],
    setPos: { bySetPos: [2], byDay: ['TU'] }
  }
  updateRecurrenceSelectors(rule, selectors)
  expect(rule).toEqual({ freq: 'MONTHLY', byHour: [9], wkst: 'MO', bySetPos: [2], byDay: ['TU'] })
  rule.freq = 'YEARLY'
  updateRecurrenceSelectors(rule, selectors)
  expect(rule).toEqual({ freq: 'YEARLY', byHour: [9], wkst: 'MO', byMonth: [4], bySetPos: [2], byDay: ['TU'] })
  rule.freq = 'WEEKLY'
  updateRecurrenceSelectors(rule, selectors)
  expect(rule).toEqual({ freq: 'WEEKLY', byHour: [9], wkst: 'MO', byDay: ['TU'] })
})
